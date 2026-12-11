/**
 * Converts Confluence storage format (XHTML) to readable plain text for the LLM,
 * and helps anchor LLM quotes back to the page. Pure functions.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  hellip: '...',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  bull: '-',
  middot: '-',
  rarr: '->',
  larr: '<-',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, e: string) => {
    if (e.startsWith('#')) {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[e.toLowerCase()] ?? match;
  });
}

export function encodeEntities(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function storageToText(xhtml: string): string {
  const code: string[] = [];
  let s = xhtml.replace(
    /<ac:plain-text-body>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/ac:plain-text-body>/g,
    (_m, body: string) => {
      code.push(body);
      return `\u0000${code.length - 1}\u0000`;
    },
  );

  s = s
    .replace(/<ac:parameter[^>]*>[\s\S]*?<\/ac:parameter>/g, '')
    .replace(/<h([1-6])[^>]*>/g, (_m, level: string) => `\n\n${'#'.repeat(Number(level))} `)
    .replace(/<\/h[1-6]>/g, '\n')
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/t[dh]>/g, ' | ')
    .replace(/<\/(p|div|li|tr|table|ul|ol|blockquote|pre)>/g, '\n')
    .replace(/<[^>]+>/g, '');

  s = decodeEntities(s)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n');

  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `\n\`\`\`\n${code[Number(i)].trim()}\n\`\`\`\n`);
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/** Lowercased, whitespace-collapsed, typographic quotes flattened. */
export function normalizeForMatch(s: string): string {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function containsQuote(pageText: string, quote: string): boolean {
  const q = normalizeForMatch(quote);
  return q.length > 0 && normalizeForMatch(pageText).includes(q);
}

/**
 * Long pages: keep the paragraphs that mention a search term, plus their
 * neighbours, so the LLM sees the relevant parts within the budget.
 */
export function focusPageText(text: string, terms: string[], maxChars = 15000): string {
  if (text.length <= maxChars) return text;
  const paras = text.split(/\n\n+/);
  const lowered = terms.map((t) => t.toLowerCase());
  const keep = new Set<number>();
  paras.forEach((p, i) => {
    const lp = p.toLowerCase();
    if (lowered.some((t) => lp.includes(t))) {
      keep.add(i - 1);
      keep.add(i);
      keep.add(i + 1);
    }
  });
  const out: string[] = [];
  let used = 0;
  let lastKept = -2;
  for (let i = 0; i < paras.length; i++) {
    if (!keep.has(i)) continue;
    const piece = (i > lastKept + 1 && out.length ? '[...]\n\n' : '') + paras[i];
    if (used + piece.length > maxChars) break;
    out.push(piece);
    used += piece.length;
    lastKept = i;
  }
  return out.length ? out.join('\n\n') : text.slice(0, maxChars);
}

/**
 * Tries to replace a stale sentence inside the storage XHTML. Works when the
 * sentence sits in one text node (the common case for prose). Returns null when
 * the text is split across markup, so the caller can fall back to a comment.
 */
export function replaceInStorage(storage: string, quote: string, replacement: string): string | null {
  const candidates = [quote, encodeEntities(quote), encodeEntities(quote).replace(/"/g, '&quot;')];
  for (const c of candidates) {
    const idx = storage.indexOf(c);
    if (idx !== -1 && storage.indexOf(c, idx + 1) === -1) {
      // Code macro bodies are CDATA: text there is raw, not entity-encoded.
      const inCdata = storage.lastIndexOf('<![CDATA[', idx) > storage.lastIndexOf(']]>', idx);
      const text = inCdata ? replacement : encodeEntities(replacement);
      return storage.slice(0, idx) + text + storage.slice(idx + c.length);
    }
  }
  return null;
}
