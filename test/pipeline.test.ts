import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_CHANGE, DEMO_DIFF, DEMO_PAGES } from '../src/demo/content';
import type { PageDriftState } from '../src/core/state';

const h = vi.hoisted(() => ({
  kv: new Map<string, unknown>(),
  secrets: new Map<string, unknown>(),
  pushed: [] as unknown[],
  pages: new Map<string, { id: string; title: string; storage: string; version: number; url: string }>(),
  states: new Map<string, PageDriftState>(),
  comments: [] as Array<{ pageId: string; body: string }>,
  updates: [] as Array<{ pageId: string; storage: string; message: string }>,
  cql: [] as string[],
  jira: { recorded: [] as string[], commented: [] as string[] },
  canEdit: true,
}));

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: async (k: string) => structuredClone(h.kv.get(k)),
    set: async (k: string, v: unknown) => void h.kv.set(k, structuredClone(v)),
    getSecret: async (k: string) => h.secrets.get(k),
    setSecret: async (k: string, v: unknown) => void h.secrets.set(k, v),
  },
}));

vi.mock('@forge/events', () => ({
  Queue: class {
    async push(e: unknown) {
      h.pushed.push(e);
      return { jobId: 'q' };
    }
  },
}));

vi.mock('../src/backend/llm', () => ({
  forgeLlm: () => async ({ user }: { user: string }) => {
    const title = /Documentation page: (.*)/.exec(user)?.[1];
    const f = (quote: string, suggestion: string, problem: string, confidence = 0.93) => ({ quote, suggestion, problem, confidence });
    if (title === 'Payments API guide') {
      return JSON.stringify({
        findings: [
          f('Send a POST request to /v1/charges with amount and currency.', 'Send a POST request to /v2/payments with amount_cents and currency.', 'Route renamed to /v2/payments and amount became amount_cents.'),
          f('Each API key can make 100 requests per minute.', 'Each API key can make 60 requests per minute.', 'RATE_LIMIT_PER_MIN lowered from 100 to 60.'),
          f('A sentence the model made up.', 'x', 'hallucinated', 0.99),
        ],
      });
    }
    if (title === 'Payments service runbook') {
      return '```json\n{"findings":[{"quote":"Rotate the key every 90 days by updating PAYMENTS_API_KEY in the vault, then restart the service.","suggestion":"Rotate the key every 90 days by updating ACME_PAYMENTS_KEY in the vault, then restart the service.","problem":"Env var renamed.","confidence":0.9}]}\n```';
    }
    return '{"findings":[]}'; // the changelog is history, not drift
  },
}));

vi.mock('../src/backend/confluence', async () => {
  const { emptyState } = await import('../src/core/state');
  return {
    asApp: () => 'app',
    asUser: () => 'user',
    searchPages: async (_r: unknown, cql: string) => {
      h.cql.push(cql);
      return [...h.pages.values()].map(({ id, title, url }) => ({ id, title, url }));
    },
    getPage: async (_r: unknown, id: string) => structuredClone(h.pages.get(id)),
    getDriftState: async (_r: unknown, id: string) => (h.states.has(id) ? { state: structuredClone(h.states.get(id)!), propertyId: `p${id}`, version: 1 } : { state: emptyState() }),
    saveDriftState: async (_r: unknown, id: string, _s: unknown, state: PageDriftState) => void h.states.set(id, structuredClone(state)),
    addFooterComment: async (_r: unknown, pageId: string, body: string) => void h.comments.push({ pageId, body }),
    updatePageBody: async (_r: unknown, page: { id: string }, storage: string, message: string) => {
      h.updates.push({ pageId: page.id, storage, message });
      const p = h.pages.get(page.id)!;
      p.storage = storage;
      p.version++;
    },
    userCan: async () => h.canEdit,
  };
});

vi.mock('../src/backend/jira', () => ({
  existingIssueKeys: async (keys: string[]) => keys.filter((k) => k === 'PAY-42'),
  recordIssueDrift: async (key: string) => void h.jira.recorded.push(key),
  commentOnIssue: async (key: string) => void h.jira.commented.push(key),
}));

const { enqueueCheck, runJob, applyFix, dismissFinding, pageDrift } = await import('../src/backend/pipeline');
const { getJob } = await import('../src/backend/store');
const { handleWebTrigger } = await import('../src/backend/webtrigger');

beforeEach(() => {
  h.kv.clear();
  h.secrets.clear();
  h.pushed.length = 0;
  h.states.clear();
  h.comments.length = 0;
  h.updates.length = 0;
  h.cql.length = 0;
  h.jira.recorded.length = 0;
  h.jira.commented.length = 0;
  h.canEdit = true;
  h.pages.clear();
  DEMO_PAGES.forEach((p, i) => h.pages.set(String(i + 1), { id: String(i + 1), title: p.title, storage: p.storage, version: 1, url: `https://site/wiki/${i + 1}` }));
});

const change = (merged: boolean) => ({
  event: 'push' as const,
  merged,
  title: DEMO_CHANGE.title,
  url: DEMO_CHANGE.url,
  sha: 'abc123',
  issueKeys: ['PAY-42', 'NOPE-1'],
});

describe('runJob', () => {
  it('finds stale statements, drops made-up quotes, and leaves the changelog alone', async () => {
    const job = await enqueueCheck(change(false), DEMO_DIFF);
    expect(h.pushed).toEqual([{ body: { jobId: job.id } }]);
    await runJob(job.id);

    const done = (await getJob(job.id))!;
    expect(done.status).toBe('done');
    expect(done.findings).toBe(3);
    expect(done.report!.pagesChecked).toBe(3);
    expect(done.report!.pages.map((p) => p.title)).toEqual(['Payments API guide', 'Payments service runbook']);
    expect(done.comment).toContain('3 statements in 2 pages will be wrong');
    expect(h.cql[0]).toContain('/v1/charges');
    expect(h.cql[0]).toContain('PAYMENTS_API_KEY');
  });

  it('does not touch pages or Jira for a pull request preview', async () => {
    const job = await enqueueCheck(change(false), DEMO_DIFF);
    await runJob(job.id);
    expect(h.states.size).toBe(0);
    expect(h.comments).toHaveLength(0);
    expect(h.jira.recorded).toHaveLength(0);
  });

  it('flags pages, comments, and updates Jira once merged', async () => {
    const job = await enqueueCheck(change(true), DEMO_DIFF);
    await runJob(job.id);
    expect([...h.states.keys()].sort()).toEqual(['1', '2']);
    expect(h.states.get('1')!.findings.filter((f) => f.status === 'open')).toHaveLength(2);
    expect(h.comments.map((c) => c.pageId).sort()).toEqual(['1', '2']);
    expect(h.jira.recorded).toEqual(['PAY-42']);
    expect(h.jira.commented).toEqual(['PAY-42']);
  });

  it('only flags pages the requesting person can edit', async () => {
    h.canEdit = false;
    const job = await enqueueCheck({ ...change(true), event: 'push', requestedBy: 'acc-1' }, DEMO_DIFF);
    await runJob(job.id);
    expect(h.states.size).toBe(0);
    expect((await getJob(job.id))!.findings).toBe(3);
  });

  it('is safe to retry after it finished', async () => {
    const job = await enqueueCheck(change(true), DEMO_DIFF);
    await runJob(job.id);
    await runJob(job.id);
    expect(h.comments).toHaveLength(2);
  });

  it('handles a missing diff without failing', async () => {
    const job = await enqueueCheck(change(false), DEMO_DIFF);
    h.pages.clear(); // search finds nothing...
    h.kv.delete(`diff:${job.id}`); // ...and the diff is gone
    await runJob(job.id);
    expect((await getJob(job.id))!.status).toBe('done');
    expect((await getJob(job.id))!.findings).toBe(0);
  });
});

describe('fixing', () => {
  async function flagged() {
    const job = await enqueueCheck(change(true), DEMO_DIFF);
    await runJob(job.id);
    return h.states.get('1')!.findings;
  }

  it('applies a fix to the page and closes the finding', async () => {
    const [first] = await flagged();
    const res = await applyFix('user' as never, '1', first.id, 'acc-1');
    expect(res.applied).toBe(true);
    expect(h.updates[0].storage).toContain('Send a POST request to /v2/payments with amount_cents and currency.');
    expect(h.updates[0].storage).not.toContain('/v1/charges with amount');
    expect(h.states.get('1')!.findings.find((f) => f.id === first.id)).toMatchObject({ status: 'fixed', resolvedBy: 'acc-1' });
    expect((await applyFix('user' as never, '1', first.id, 'acc-1')).applied).toBe(false);
  });

  it('dismisses a finding', async () => {
    const [, second] = await flagged();
    expect((await dismissFinding('user' as never, '1', second.id, 'acc-1')).applied).toBe(true);
    expect(h.states.get('1')!.findings.find((f) => f.id === second.id)!.status).toBe('dismissed');
  });

  it('auto-closes findings someone fixed by hand', async () => {
    await flagged();
    const page = h.pages.get('1')!;
    page.storage = page.storage.replace('100 requests per minute', '60 requests per minute');
    const view = await pageDrift('user' as never, '1');
    expect(view.open.map((f) => f.quote)).toEqual(['Send a POST request to /v1/charges with amount and currency.']);
    expect(view.resolved[0]).toMatchObject({ resolvedBy: 'auto' });
  });
});

describe('web trigger', () => {
  const req = (body: unknown, secret?: string) => ({
    method: 'POST' as const,
    path: '/',
    body: JSON.stringify(body),
    headers: (secret ? { 'X-DocDrift-Secret': [secret] } : {}) as Record<string, string[]>,
    queryParameters: {},
  });

  it('rejects a missing or wrong secret', async () => {
    expect((await handleWebTrigger(req({ action: 'check' }))).statusCode).toBe(401);
    expect((await handleWebTrigger(req({ action: 'check' }, 'nope'))).statusCode).toBe(401);
  });

  it('queues a check and reports status', async () => {
    const { getWebhookSecret } = await import('../src/backend/store');
    const secret = await getWebhookSecret();
    expect((await handleWebTrigger(req({ action: 'check', title: 'x' }, secret))).statusCode).toBe(400);

    const res = await handleWebTrigger(
      req({ action: 'check', event: 'pull_request', merged: false, title: '#42 Move to v2', ref: 'feature/PAY-42-v2', text: 'Fixes OPS-9', diff: DEMO_DIFF }, secret),
    );
    expect(res.statusCode).toBe(202);
    const { jobId } = JSON.parse(res.body!);
    expect((await getJob(jobId))!.change).toMatchObject({ event: 'pull_request', merged: false, issueKeys: ['PAY-42', 'OPS-9'] });

    const status = await handleWebTrigger(req({ action: 'status', jobId }, secret));
    expect(JSON.parse(status.body!)).toMatchObject({ status: 'queued' });
    expect((await handleWebTrigger(req({ action: 'status', jobId: 'nope' }, secret))).statusCode).toBe(404);
  });
});
