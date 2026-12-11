import { describe, expect, it } from 'vitest';
import {
  emptyState,
  findingId,
  MAX_STORED_FINDINGS,
  mergeFindings,
  openFindings,
  reconcileWithPage,
  resolveFinding,
} from '../src/core/state';

const change = { title: 'PAY-42 Move to v2', url: 'https://github.com/acme/payments/pull/42', sha: 'abc123' };
const f1 = { quote: 'Each API key can make 100 requests per minute.', problem: 'Lowered', suggestion: 'Each API key can make 60 requests per minute.', confidence: 0.9 };
const f2 = { quote: 'Send a POST request to /v1/charges.', problem: 'Renamed', suggestion: 'Send a POST request to /v2/payments.', confidence: 0.95 };

describe('findingId', () => {
  it('is stable and ignores whitespace and case', () => {
    expect(findingId('A  b', 'x')).toBe(findingId('a b', 'x'));
    expect(findingId('a b', 'x')).not.toBe(findingId('a b', 'y'));
  });
});

describe('mergeFindings', () => {
  it('adds findings as open', () => {
    const s = mergeFindings(undefined, [f1, f2], change, 't1');
    expect(openFindings(s)).toHaveLength(2);
    expect(s.findings[0]).toMatchObject({ status: 'open', change, createdAt: 't1' });
  });

  it('refreshes an open duplicate instead of adding it again', () => {
    const s1 = mergeFindings(undefined, [f1], change, 't1');
    const s2 = mergeFindings(s1, [{ ...f1, quote: f1.quote.toUpperCase(), suggestion: 'new' }], { ...change, sha: 'def' }, 't2');
    expect(s2.findings).toHaveLength(1);
    expect(s2.findings[0]).toMatchObject({ suggestion: 'new', createdAt: 't2' });
  });

  it('caps stored findings, dropping old resolved ones first', () => {
    let s = emptyState('t0');
    for (let i = 0; i < MAX_STORED_FINDINGS; i++) {
      s = mergeFindings(s, [{ ...f1, quote: `closed ${i}` }], change, 't1');
      s = resolveFinding(s, s.findings[s.findings.length - 1].id, 'fixed', 'u', `r${String(i).padStart(2, '0')}`).state;
    }
    s = mergeFindings(s, [f1, f2], change, 't2');
    expect(s.findings).toHaveLength(MAX_STORED_FINDINGS);
    expect(openFindings(s)).toHaveLength(2);
    expect(s.findings.some((f) => f.quote === 'closed 0')).toBe(false);
  });
});

describe('resolveFinding', () => {
  it('resolves an open finding once', () => {
    const s = mergeFindings(undefined, [f1], change, 't1');
    const id = s.findings[0].id;
    const r = resolveFinding(s, id, 'dismissed', 'acc-1', 't2');
    expect(r.finding).toMatchObject({ status: 'dismissed', resolvedBy: 'acc-1', resolvedAt: 't2' });
    expect(resolveFinding(r.state, id, 'fixed', 'acc-2').finding).toBeUndefined();
  });
});

describe('reconcileWithPage', () => {
  it('auto-closes findings whose sentence is gone', () => {
    const s = mergeFindings(undefined, [f1, f2], change, 't1');
    const page = 'Send a POST request to /v1/charges.\nEach API key can make 60 requests per minute.';
    const r = reconcileWithPage(s, page, 't2');
    expect(r.changed).toBe(true);
    expect(openFindings(r.state).map((f) => f.quote)).toEqual([f2.quote]);
    expect(r.state.findings.find((f) => f.quote === f1.quote)).toMatchObject({ status: 'fixed', resolvedBy: 'auto' });
  });

  it('reports no change when everything is still there', () => {
    const s = mergeFindings(undefined, [f1], change, 't1');
    expect(reconcileWithPage(s, f1.quote).changed).toBe(false);
  });
});
