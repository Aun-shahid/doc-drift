/**
 * Prompt construction and response parsing for the stale-doc check.
 * The LLM call itself is injected, so this stays testable and provider-agnostic.
 */

import { containsQuote, normalizeForMatch } from './confluence-text';

export interface StaleFinding {
  /** Exact text from the page that the change makes wrong. */
  quote: string;
  /** Why it is wrong, citing the change. */
  problem: string;
  /** Corrected replacement for exactly the quoted text. */
  suggestion: string;
  confidence: number;
}

export interface PromptInput {
  changeTitle: string;
  diffText: string;
  pageTitle: string;
  pageText: string;
}

export interface Messages {
  system: string;
  user: string;
}

export const SYSTEM_PROMPT = `You are Doc Drift, a reviewer that finds statements in documentation that a code change has made false.

Report a statement only when the diff clearly contradicts it, for example:
- an endpoint, function, CLI command or flag was renamed or removed
- an environment variable or config key was renamed or removed
- a default value, limit, timeout, port, version or unit changed
- a parameter, field or response shape changed
- a documented behaviour or step no longer matches the code

Do not report:
- missing documentation for new features
- style, grammar or formatting
- anything you are not sure the diff contradicts

Rules for each finding:
- "quote" must be copied verbatim from the page: one sentence, table row or code line, under 300 characters.
- "suggestion" is the corrected replacement for exactly that quote. Keep the original wording and only change what is now wrong.
- "problem" is one short sentence naming what changed in the code.
- "confidence" is 0 to 1. Use 0.9 or higher only when the diff shows the exact old and new values.

Respond with JSON only, no prose:
{"findings":[{"quote":"...","problem":"...","suggestion":"...","confidence":0.9}]}
If nothing on the page is contradicted, respond {"findings":[]}.`;

export function buildMessages(input: PromptInput): Messages {
  const user = [
    `Code change: ${input.changeTitle}`,
    '',
    '<diff>',
    input.diffText,
    '</diff>',
    '',
    `Documentation page: ${input.pageTitle}`,
    '',
    '<page>',
    input.pageText,
    '</page>',
    '',
    'List every statement on this page that the change makes false.',
  ].join('\n');
  return { system: SYSTEM_PROMPT, user };
}

function extractJson(raw: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(raw);
  const text = fenced ? fenced[1] : raw;
  const objStart = text.indexOf('{');
  const arrStart = text.indexOf('[');
  const useArray = arrStart !== -1 && (objStart === -1 || arrStart < objStart);
  const start = useArray ? arrStart : objStart;
  const end = text.lastIndexOf(useArray ? ']' : '}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * Validates the model output and drops anything that is not anchored to the
 * page: every finding must quote text that really exists on the page.
 */
export function parseFindings(raw: string, pageText: string, minConfidence = 0.5): StaleFinding[] {
  const parsed = extractJson(raw);
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { findings?: unknown }).findings)
      ? (parsed as { findings: unknown[] }).findings
      : [];

  const seen = new Set<string>();
  const out: StaleFinding[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const quote = asString(rec.quote);
    const suggestion = asString(rec.suggestion);
    const problem = asString(rec.problem) || 'Contradicted by this change.';
    const rawConf = typeof rec.confidence === 'number' ? rec.confidence : Number(rec.confidence);
    const confidence = Number.isFinite(rawConf) ? Math.min(1, Math.max(0, rawConf)) : 0.6;

    if (!quote || quote.length > 600 || !suggestion) continue;
    if (normalizeForMatch(quote) === normalizeForMatch(suggestion)) continue;
    if (confidence < minConfidence) continue;
    if (!containsQuote(pageText, quote)) continue;
    const key = normalizeForMatch(quote);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ quote, problem, suggestion, confidence });
  }
  return out.sort((a, b) => b.confidence - a.confidence);
}

export type LlmCall = (messages: Messages) => Promise<string>;

export async function analyzePage(llm: LlmCall, input: PromptInput, minConfidence = 0.5): Promise<StaleFinding[]> {
  const raw = await llm(buildMessages(input));
  return parseFindings(raw, input.pageText, minConfidence);
}
