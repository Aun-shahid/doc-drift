import { kvs } from '@forge/kvs';
import { randomBytes, randomUUID } from 'node:crypto';
import type { DriftReport } from '../core/report';

export type JobStatus = 'queued' | 'running' | 'done' | 'error';

export interface ChangeMeta {
  /** pull_request: a heads-up before merge. push: the change has landed. manual: from the UI, Rovo or MCP. */
  event: 'pull_request' | 'push' | 'manual';
  /** True when the code has shipped, so pages get flagged, commented and linked to Jira. */
  merged: boolean;
  title: string;
  url?: string;
  repo?: string;
  ref?: string;
  sha?: string;
  issueKeys: string[];
  /** accountId for checks started from the UI, Rovo or MCP. Results are filtered to what they can see. */
  requestedBy?: string;
  /** Pages to check even if search misses them. Used for the sample pages, which search may not have indexed yet. */
  extraPageIds?: string[];
}

export interface Job {
  id: string;
  status: JobStatus;
  progress?: string;
  createdAt: string;
  finishedAt?: string;
  change: ChangeMeta;
  report?: DriftReport;
  comment?: string;
  findings?: number;
  error?: string;
}

export interface Settings {
  /** Limit the search to these spaces. Empty means all spaces the app can see. */
  spaceKeys: string[];
  minConfidence: number;
  maxPages: number;
  model: string;
  commentOnPages: boolean;
  commentOnJira: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  spaceKeys: [],
  minConfidence: 0.6,
  maxPages: 8,
  model: 'claude-sonnet-5-5',
  commentOnPages: true,
  commentOnJira: true,
};

/** KVS values are capped at 240 KiB; leave room for JSON escaping. */
export const MAX_DIFF_CHARS = 180_000;
const RECENT_KEY = 'jobs:recent';
const SECRET_KEY = 'webhook-secret';

export async function createJob(change: ChangeMeta, diff: string): Promise<Job> {
  const job: Job = { id: randomUUID(), status: 'queued', createdAt: new Date().toISOString(), change };
  await kvs.set(`diff:${job.id}`, diff.slice(0, MAX_DIFF_CHARS));
  await kvs.set(`job:${job.id}`, job);
  const recent = (await kvs.get<string[]>(RECENT_KEY)) ?? [];
  await kvs.set(RECENT_KEY, [job.id, ...recent.filter((id) => id !== job.id)].slice(0, 20));
  return job;
}

export const getJob = (id: string) => kvs.get<Job>(`job:${id}`);
export const getDiff = (id: string) => kvs.get<string>(`diff:${id}`);

export async function updateJob(id: string, patch: Partial<Job>): Promise<Job> {
  const job = await getJob(id);
  if (!job) throw new Error(`Job ${id} not found`);
  const next = { ...job, ...patch };
  await kvs.set(`job:${id}`, next);
  return next;
}

export async function recentJobs(limit = 10): Promise<Job[]> {
  const ids = ((await kvs.get<string[]>(RECENT_KEY)) ?? []).slice(0, limit);
  const jobs = await Promise.all(ids.map((id) => getJob(id)));
  return jobs.filter((j): j is Job => Boolean(j));
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...((await kvs.get<Partial<Settings>>('settings')) ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  next.minConfidence = Math.min(0.95, Math.max(0.3, Number(next.minConfidence) || DEFAULT_SETTINGS.minConfidence));
  next.maxPages = Math.min(20, Math.max(1, Math.round(Number(next.maxPages) || DEFAULT_SETTINGS.maxPages)));
  next.spaceKeys = next.spaceKeys.map((k) => k.trim()).filter(Boolean);
  await kvs.set('settings', next);
  return next;
}

const SAMPLE_PAGES_KEY = 'sample-pages';

/** Remembers the sample pages so the sample run can check them before search has indexed them. */
export async function rememberSamplePages(ids: string[]): Promise<void> {
  await kvs.set(SAMPLE_PAGES_KEY, ids.slice(0, 10));
}

export async function samplePageIds(): Promise<string[]> {
  return (await kvs.get<string[]>(SAMPLE_PAGES_KEY)) ?? [];
}

/** The shared secret the GitHub Action sends. Created on first use. */
export async function getWebhookSecret(): Promise<string> {
  const existing = await kvs.getSecret<string>(SECRET_KEY);
  if (existing) return existing;
  return rotateWebhookSecret();
}

export async function rotateWebhookSecret(): Promise<string> {
  const secret = randomBytes(24).toString('base64url');
  await kvs.setSecret(SECRET_KEY, secret);
  return secret;
}
