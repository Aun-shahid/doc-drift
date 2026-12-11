/**
 * Parses unified diffs (git diff output) and pulls out the terms most likely to
 * appear in documentation: routes, env vars, CLI flags, config keys, identifiers.
 * Pure functions, no Forge dependencies.
 */

export type FileStatus = 'modified' | 'added' | 'deleted' | 'renamed';

export interface FileDiff {
  path: string;
  oldPath?: string;
  status: FileStatus;
  added: string[];
  removed: string[];
  /** Raw hunk lines, including @@ headers and +/-/space prefixes. */
  patch: string[];
}

const HUNK_HEADER = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/;

function stripPathPrefix(p: string): string {
  return p.split('\t')[0].trim().replace(/^[ab]\//, '');
}

export function parseUnifiedDiff(diff: string): FileDiff[] {
  const files: FileDiff[] = [];
  let cur: FileDiff | undefined;
  let curHasHunk = false;
  let oldLeft = 0;
  let newLeft = 0;

  const open = (path: string): FileDiff => {
    const f: FileDiff = { path, status: 'modified', added: [], removed: [], patch: [] };
    files.push(f);
    curHasHunk = false;
    return f;
  };

  for (const line of diff.split(/\r?\n/)) {
    // A new file header always ends the hunk, even if its line counts were wrong.
    if (line.startsWith('diff --git ')) oldLeft = newLeft = 0;

    // Inside a hunk: consume exactly the number of lines the header promised,
    // so a removed line like "-- comment" is never mistaken for a file header.
    if (cur && (oldLeft > 0 || newLeft > 0)) {
      if (line.startsWith('\\')) continue; // "\ No newline at end of file"
      cur.patch.push(line);
      if (line.startsWith('+')) {
        cur.added.push(line.slice(1));
        newLeft--;
      } else if (line.startsWith('-')) {
        cur.removed.push(line.slice(1));
        oldLeft--;
      } else {
        oldLeft--;
        newLeft--;
      }
      continue;
    }

    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      if (!cur) cur = open('');
      curHasHunk = true;
      oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1]);
      newLeft = hunk[2] === undefined ? 1 : Number(hunk[2]);
      cur.patch.push(line);
      continue;
    }

    if (line.startsWith('diff --git ')) {
      const m = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      cur = open(m ? m[2] : '');
      continue;
    }
    if (line.startsWith('--- ')) {
      // Plain diffs (no "diff --git" line) start a new file at "---".
      if (!cur || curHasHunk) cur = open('');
      const p = stripPathPrefix(line.slice(4));
      if (p === '/dev/null') cur.status = 'added';
      else if (!cur.path) cur.path = p;
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('+++ ')) {
      const p = stripPathPrefix(line.slice(4));
      if (p === '/dev/null') cur.status = 'deleted';
      else cur.path = p;
    } else if (line.startsWith('rename from ')) {
      cur.oldPath = line.slice('rename from '.length).trim();
      cur.status = 'renamed';
    } else if (line.startsWith('rename to ')) {
      cur.path = line.slice('rename to '.length).trim();
    } else if (line.startsWith('deleted file mode')) {
      cur.status = 'deleted';
    } else if (line.startsWith('new file mode')) {
      cur.status = 'added';
    }
  }
  return files;
}

const IGNORED_PATH =
  /(^|\/)(node_modules|dist|build|vendor|coverage|\.next)\/|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|go\.sum|composer\.lock)$|\.(png|jpe?g|gif|webp|svg|ico|pdf|zip|gz|woff2?|ttf|map|snap)$|\.min\.(js|css)$/i;

/** Drops lockfiles, build output and binaries: they never explain doc drift. */
export function relevantFiles(files: FileDiff[]): FileDiff[] {
  return files.filter((f) => f.path && !IGNORED_PATH.test(f.path));
}

export type TermKind = 'route' | 'env' | 'flag' | 'file' | 'identifier' | 'key';
export type TermChange = 'removed' | 'modified' | 'added';

export interface Term {
  value: string;
  kind: TermKind;
  /** removed: gone after the change (renamed or deleted). modified: on lines that changed. */
  change: TermChange;
}

const KIND_PRIORITY: Record<TermKind, number> = {
  route: 0,
  env: 1,
  flag: 2,
  file: 3,
  identifier: 4,
  key: 5,
};
const CHANGE_PRIORITY: Record<TermChange, number> = { removed: 0, modified: 1, added: 2 };

const PATTERNS: Array<[TermKind, RegExp]> = [
  ['route', /(?<![\w./:@-])\/(?:[A-Za-z0-9_{}:.-]+\/)*[A-Za-z0-9_{}:-]+/g],
  ['env', /\b[A-Z][A-Z0-9]*_[A-Z0-9_]*[A-Z0-9]\b/g],
  ['flag', /(?<![\w-])--[a-z][a-z0-9]*(?:-[a-z0-9]+)*/g],
  ['identifier', /\b[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+\b/g], // camelCase
  ['identifier', /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g], // snake_case
  ['identifier', /\b[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+\b/g], // PascalCase
];
const CONFIG_KEY = /^\s*["']?([A-Za-z_][A-Za-z0-9_.-]{3,})["']?\s*[:=]/;

const STOPWORDS = new Set(
  [
    'toString', 'forEach', 'useState', 'useEffect', 'useMemo', 'useCallback', 'useRef', 'useContext',
    'parseInt', 'parseFloat', 'setTimeout', 'setInterval', 'clearTimeout', 'addEventListener',
    'removeEventListener', 'getElementById', 'querySelector', 'querySelectorAll', 'className',
    'onClick', 'onChange', 'innerHTML', 'textContent', 'preventDefault', 'stopPropagation',
    'toLowerCase', 'toUpperCase', 'startsWith', 'endsWith', 'indexOf', 'isArray', 'hasOwnProperty',
    'readOnly', 'console', 'module_exports', 'self_', '__init__', '__name__', '__main__',
    'JSON', 'TODO', 'FIXME', 'Promise', 'Object', 'Array', 'String', 'Number', 'Boolean',
    'TypeError', 'ReactNode', 'JSX', 'const', 'return', 'import', 'export', 'default',
  ].map((s) => s.toLowerCase()),
);

function cleanTerm(kind: TermKind, raw: string): string | null {
  let v = raw.replace(/[.:,;]+$/, '');
  if (STOPWORDS.has(v.toLowerCase())) return null;
  switch (kind) {
    case 'route':
      if (v.length < 4 || !/[A-Za-z]/.test(v) || v.startsWith('//')) return null;
      if (/\.[A-Za-z0-9]{1,5}$/.test(v)) return null; // looks like a file path
      if (!/^\/[A-Za-z0-9_{:]/.test(v)) return null;
      return v;
    case 'env':
      return v.length >= 4 ? v : null;
    case 'flag':
      return v.length >= 4 ? v : null;
    default:
      return v.length >= 5 ? v : null;
  }
}

function termsInLine(line: string): Array<[TermKind, string]> {
  const out: Array<[TermKind, string]> = [];
  for (const [kind, re] of PATTERNS) {
    for (const m of line.matchAll(re)) {
      const v = cleanTerm(kind, m[0]);
      if (v) out.push([kind, v]);
    }
  }
  const key = CONFIG_KEY.exec(line);
  if (key && !STOPWORDS.has(key[1].toLowerCase())) out.push(['key', key[1]]);
  return out;
}

function basename(p: string): string {
  return p.split('/').pop() ?? p;
}

/**
 * Ranks terms by how likely they are to appear in now-wrong documentation.
 * Terms that disappeared (renamed or deleted) rank first, then terms on changed lines.
 */
export function extractTerms(files: FileDiff[], max = 12): Term[] {
  const removed = new Map<string, TermKind>();
  const added = new Map<string, TermKind>();
  const fileTerms: Term[] = [];

  for (const f of relevantFiles(files)) {
    for (const line of f.removed) for (const [k, v] of termsInLine(line)) if (!removed.has(v)) removed.set(v, k);
    for (const line of f.added) for (const [k, v] of termsInLine(line)) if (!added.has(v)) added.set(v, k);
    if ((f.status === 'deleted' || f.status === 'renamed') && (f.oldPath || f.status === 'deleted')) {
      const name = basename(f.oldPath ?? f.path);
      if (name.length >= 4) fileTerms.push({ value: name, kind: 'file', change: 'removed' });
    }
  }

  const terms: Term[] = [...fileTerms];
  for (const [value, kind] of removed) {
    terms.push({ value, kind, change: added.has(value) ? 'modified' : 'removed' });
  }
  for (const [value, kind] of added) {
    if (!removed.has(value)) terms.push({ value, kind, change: 'added' });
  }

  const seen = new Set<string>();
  return terms
    .sort(
      (a, b) =>
        CHANGE_PRIORITY[a.change] - CHANGE_PRIORITY[b.change] ||
        KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind] ||
        b.value.length - a.value.length,
    )
    .filter((t) => (seen.has(t.value) ? false : (seen.add(t.value), true)))
    .slice(0, max);
}

/** Terms worth searching docs for. New-only terms can't make existing docs wrong. */
export function searchTerms(terms: Term[]): string[] {
  return terms.filter((t) => t.change !== 'added').map((t) => t.value);
}

/** Renders the diff for the LLM, capped per file and in total. */
export function renderDiffForPrompt(files: FileDiff[], maxChars = 12000, perFileMax = 4000): string {
  const parts: string[] = [];
  let used = 0;
  const relevant = relevantFiles(files).sort((a, b) => b.removed.length - a.removed.length);
  for (const f of relevant) {
    const header = `### ${f.oldPath && f.oldPath !== f.path ? `${f.oldPath} -> ` : ''}${f.path} (${f.status})`;
    let body = f.patch.join('\n');
    if (body.length > perFileMax) body = body.slice(0, perFileMax) + '\n[... file diff truncated ...]';
    const chunk = `${header}\n${body}`;
    if (used + chunk.length > maxChars) {
      parts.push(`[... ${relevant.length - parts.length} more file(s) omitted ...]`);
      break;
    }
    parts.push(chunk);
    used += chunk.length;
  }
  return parts.join('\n\n');
}

const NOT_ISSUE_KEYS = new Set(['UTF', 'SHA', 'ISO', 'RFC', 'CVE', 'HTTP', 'TLS', 'SSL', 'AES', 'RSA', 'GPT', 'ES', 'PEP', 'X']);

/** Jira keys like PAY-123 from PR titles, branch names and commit messages. */
export function extractIssueKeys(...texts: Array<string | undefined>): string[] {
  const keys = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(/\b([A-Z][A-Z0-9]{1,9})-(\d+)\b/g)) {
      if (!NOT_ISSUE_KEYS.has(m[1])) keys.add(`${m[1]}-${m[2]}`);
    }
  }
  return [...keys];
}
