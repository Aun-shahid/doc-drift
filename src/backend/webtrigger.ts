import type { WebTriggerRequest, WebTriggerResponse } from '@forge/api';
import { timingSafeEqual } from 'node:crypto';
import { extractIssueKeys } from '../core/diff';
import { asApp, listSpaces } from './confluence';
import { seedDemoPages } from './demo';
import { enqueueCheck } from './pipeline';
import { getJob, getWebhookSecret, type ChangeMeta } from './store';

function json(statusCode: number, body: unknown): WebTriggerResponse {
  return { statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body) };
}

function header(req: WebTriggerRequest, name: string): string {
  const entry = Object.entries(req.headers ?? {}).find(([k]) => k.toLowerCase() === name);
  return entry?.[1]?.[0] ?? '';
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const str = (v: unknown, max = 500): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/**
 * Called by the GitHub Action.
 *   POST {action:"check", event, merged, title, url, repo, ref, sha, text, diff} -> 202 {jobId}
 *   POST {action:"status", jobId} -> {status, progress, findings, comment}
 *
 * Operator-only (requires the DOCDRIFT_SECRET Forge variable, not the per-site secret):
 *   POST {action:"spaces"} -> [{id, key, name}]
 *   POST {action:"seed", spaceKey, reset?} -> {created, reset, skipped}
 */
export async function handleWebTrigger(req: WebTriggerRequest): Promise<WebTriggerResponse> {
  const given = header(req, 'x-docdrift-secret');
  const operatorSecret = process.env.DOCDRIFT_SECRET ?? '';
  const isOperator = operatorSecret.length >= 16 && safeEqual(given, operatorSecret);
  if (!isOperator && !safeEqual(given, await getWebhookSecret())) {
    return json(401, { error: 'Missing or wrong x-docdrift-secret header.' });
  }

  let body: Record<string, unknown>;
  try {
    body = req.method === 'GET' ? { action: 'status', jobId: req.queryParameters?.jobId?.[0] } : JSON.parse(req.body || '{}');
  } catch {
    return json(400, { error: 'Body must be JSON.' });
  }

  if (body.action === 'status') {
    const job = typeof body.jobId === 'string' ? await getJob(body.jobId) : undefined;
    if (!job) return json(404, { error: 'Unknown job.' });
    return json(200, { status: job.status, progress: job.progress, findings: job.findings, comment: job.comment, error: job.error });
  }

  if (body.action === 'spaces' || body.action === 'seed') {
    if (!isOperator) return json(403, { error: 'Operator secret required.' });
    try {
      if (body.action === 'spaces') return json(200, await listSpaces(asApp()));
      const spaceKey = str(body.spaceKey, 50);
      if (!spaceKey) return json(400, { error: '"spaceKey" is required.' });
      return json(200, await seedDemoPages(asApp(), spaceKey, body.reset === true));
    } catch (err) {
      return json(500, { error: (err as Error).message });
    }
  }

  if (body.action !== 'check') return json(400, { error: 'action must be "check" or "status".' });
  const diff = typeof body.diff === 'string' ? body.diff : '';
  const title = str(body.title, 300);
  if (!diff.trim() || !title) return json(400, { error: '"diff" and "title" are required.' });

  const event = body.event === 'push' || body.event === 'pull_request' ? body.event : 'manual';
  const change: ChangeMeta = {
    event,
    merged: body.merged === true,
    title,
    url: str(body.url),
    repo: str(body.repo, 200),
    ref: str(body.ref, 200),
    sha: str(body.sha, 64),
    issueKeys: extractIssueKeys(title, str(body.ref, 200), str(body.text, 20000)),
  };
  const job = await enqueueCheck(change, diff);
  return json(202, { jobId: job.id, status: job.status });
}
