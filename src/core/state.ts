/**
 * Per-page drift state, stored on the Confluence page as a content property.
 * Pure functions: merging new findings and reconciling with the live page.
 */

import type { StaleFinding } from './analysis';
import { containsQuote, normalizeForMatch } from './confluence-text';

export type FindingStatus = 'open' | 'fixed' | 'dismissed';

export interface ChangeRef {
  title: string;
  url?: string;
  repo?: string;
  sha?: string;
  issueKeys?: string[];
}

export interface StoredFinding extends StaleFinding {
  id: string;
  status: FindingStatus;
  change: ChangeRef;
  createdAt: string;
  resolvedAt?: string;
  /** accountId, or "auto" when the sentence disappeared from the page. */
  resolvedBy?: string;
}

export interface PageDriftState {
  findings: StoredFinding[];
  updatedAt: string;
}

/** Content properties are capped at 32 KB, so keep the history short. */
export const MAX_STORED_FINDINGS = 30;
export const STALE_LABEL = 'doc-drift-stale';

export function emptyState(now = new Date().toISOString()): PageDriftState {
  return { findings: [], updatedAt: now };
}

export function openFindings(state: PageDriftState | undefined): StoredFinding[] {
  return state?.findings.filter((f) => f.status === 'open') ?? [];
}

export function findingId(quote: string, sha = ''): string {
  // Short stable hash (FNV-1a) so the same quote from the same change keeps its id.
  let h = 0x811c9dc5;
  for (const ch of `${normalizeForMatch(quote)}|${sha}`) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * Adds new findings. A quote that is already open is refreshed rather than
 * duplicated. Resolved history is trimmed first when over the cap.
 */
export function mergeFindings(
  state: PageDriftState | undefined,
  incoming: StaleFinding[],
  change: ChangeRef,
  now = new Date().toISOString(),
): PageDriftState {
  const findings = [...(state?.findings ?? [])];
  for (const f of incoming) {
    const key = normalizeForMatch(f.quote);
    const existing = findings.findIndex((x) => x.status === 'open' && normalizeForMatch(x.quote) === key);
    const stored: StoredFinding = {
      ...f,
      id: findingId(f.quote, change.sha ?? change.url ?? change.title),
      status: 'open',
      change,
      createdAt: now,
    };
    if (existing >= 0) findings[existing] = stored;
    else findings.push(stored);
  }
  return { findings: trim(findings), updatedAt: now };
}

function trim(findings: StoredFinding[]): StoredFinding[] {
  if (findings.length <= MAX_STORED_FINDINGS) return findings;
  const open = findings.filter((f) => f.status === 'open');
  const closed = findings
    .filter((f) => f.status !== 'open')
    .sort((a, b) => (b.resolvedAt ?? '').localeCompare(a.resolvedAt ?? ''));
  return [...open.slice(-MAX_STORED_FINDINGS), ...closed].slice(0, MAX_STORED_FINDINGS);
}

export function resolveFinding(
  state: PageDriftState,
  id: string,
  status: Exclude<FindingStatus, 'open'>,
  by: string,
  now = new Date().toISOString(),
): { state: PageDriftState; finding?: StoredFinding } {
  let finding: StoredFinding | undefined;
  const findings = state.findings.map((f) => {
    if (f.id !== id || f.status !== 'open') return f;
    finding = { ...f, status, resolvedAt: now, resolvedBy: by };
    return finding;
  });
  return { state: { findings, updatedAt: finding ? now : state.updatedAt }, finding };
}

/**
 * Closes open findings whose stale sentence is no longer on the page, for
 * example because someone fixed it by hand. Returns whether anything changed.
 */
export function reconcileWithPage(
  state: PageDriftState,
  pageText: string,
  now = new Date().toISOString(),
): { state: PageDriftState; changed: boolean } {
  let changed = false;
  const findings = state.findings.map((f) => {
    if (f.status !== 'open' || containsQuote(pageText, f.quote)) return f;
    changed = true;
    return { ...f, status: 'fixed' as const, resolvedAt: now, resolvedBy: 'auto' };
  });
  return { state: changed ? { findings, updatedAt: now } : state, changed };
}
