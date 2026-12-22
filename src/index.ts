/**
 * Forge entry points. Each export is referenced by a function in manifest.yml.
 */

import { webTrigger, type WebTriggerRequest } from '@forge/api';
import type { AsyncEvent } from '@forge/events';
import Resolver from '@forge/resolver';
import { countFindings, renderPrComment } from './core/report';
import { openFindings } from './core/state';
import { DEMO_CHANGE, DEMO_DIFF } from './demo/content';
import { seedDemoPages } from './backend/demo';
import {
  asApp,
  asUser,
  getDriftState,
  listSpaces,
  listStalePages,
  userCan,
} from './backend/confluence';
import { getIssueDrift } from './backend/jira';
import { applyFix, dismissFinding, enqueueCheck, pageDrift, reportFor, runJob } from './backend/pipeline';
import { getJob, getSettings, getWebhookSecret, recentJobs, rotateWebhookSecret, samplePageIds, saveSettings, type Settings } from './backend/store';
import { handleWebTrigger } from './backend/webtrigger';

const SETTINGS_MODULE = 'docdrift-settings';
const HOOK_KEY = 'docdrift-hook';

/* ---------- GitHub Action -> web trigger -> queue -> consumer ---------- */

export const hook = (req: WebTriggerRequest) => handleWebTrigger(req);

export async function analyze(event: AsyncEvent<{ jobId: string }>) {
  await runJob(event.body.jobId);
}

/* ---------- UI resolvers ---------- */

interface ResolverContext {
  accountId?: string;
  moduleKey?: string;
  extension?: { content?: { id?: string }; issue?: { key?: string } };
}

function requireAdminModule(context: ResolverContext) {
  if (context.moduleKey !== SETTINGS_MODULE) throw new Error('Only available from the Doc Drift settings page.');
}

function pageIdOf(context: ResolverContext, payload?: { pageId?: string }): string {
  const id = context.extension?.content?.id ?? payload?.pageId;
  if (!id) throw new Error('No page in context.');
  return String(id);
}

async function overview(accountId?: string) {
  const pages = await listStalePages(asUser());
  const withCounts = await Promise.all(
    pages.map(async (p) => ({ ...p, open: openFindings((await getDriftState(asUser(), p.id)).state).length })),
  );
  const jobs = await recentJobs(8);
  return {
    stale: withCounts.filter((p) => p.open > 0),
    jobs: jobs.map((j) => ({
      id: j.id,
      title: j.change.title,
      url: j.change.url,
      event: j.change.event,
      merged: j.change.merged,
      status: j.status,
      findings: j.findings,
      createdAt: j.createdAt,
      mine: j.change.requestedBy === accountId,
    })),
  };
}

const resolver = new Resolver();

// Confluence byline popup
resolver.define('getPageDrift', async ({ context, payload }) => pageDrift(asUser(), pageIdOf(context as ResolverContext, payload)));
resolver.define('applyFix', async ({ context, payload }) =>
  applyFix(asUser(), pageIdOf(context as ResolverContext, payload), String(payload.findingId), (context as ResolverContext).accountId ?? 'unknown'),
);
resolver.define('dismiss', async ({ context, payload }) =>
  dismissFinding(asUser(), pageIdOf(context as ResolverContext, payload), String(payload.findingId), (context as ResolverContext).accountId ?? 'unknown'),
);

// Jira issue panel
resolver.define('getIssueDrift', async ({ context }) => {
  const ctx = context as ResolverContext;
  const key = ctx.extension?.issue?.key;
  if (!key) throw new Error('No issue in context.');
  const changes = await getIssueDrift(key);
  // Live counts, and only pages this person can read in Confluence.
  return Promise.all(
    changes.map(async (c) => ({
      ...c,
      pages: (
        await Promise.all(
          c.pages.map(async (p) => {
            if (!(await userCan(ctx.accountId, p.pageId, 'read'))) return undefined;
            const open = openFindings((await getDriftState(asApp(), p.pageId)).state).length;
            return { ...p, open };
          }),
        )
      ).filter(Boolean),
    })),
  );
});

// Doc Drift home (global page)
resolver.define('getOverview', async ({ context }) => overview((context as ResolverContext).accountId));
resolver.define('getSpaces', async () => listSpaces(asUser()));
resolver.define('createDemoPages', async ({ payload }) => seedDemoPages(asUser(), String(payload.spaceKey ?? ''), payload.reset === true));
resolver.define('runCheck', async ({ context, payload }) => {
  const ctx = context as ResolverContext;
  const sample = payload.sample === true;
  const diff = sample ? DEMO_DIFF : String(payload.diff ?? '');
  if (!diff.trim()) throw new Error('Paste a diff first.');
  const job = await enqueueCheck(
    {
      event: 'manual',
      merged: payload.merged === true,
      title: sample ? DEMO_CHANGE.title : String(payload.title || 'Manual check'),
      url: sample ? DEMO_CHANGE.url : undefined,
      issueKeys: [],
      requestedBy: ctx.accountId,
      extraPageIds: sample ? await samplePageIds() : undefined,
    },
    diff,
  );
  return { jobId: job.id };
});
resolver.define('getJob', async ({ context, payload }) => {
  const ctx = context as ResolverContext;
  const job = await getJob(String(payload.jobId));
  if (!job) throw new Error('Unknown job.');
  if (job.change.requestedBy !== ctx.accountId) throw new Error('You can only view checks you started.');
  const report = await reportFor(job, ctx.accountId);
  return { status: job.status, progress: job.progress, error: job.error, report, comment: report ? renderPrComment(report) : undefined };
});

// Settings (admin only)
resolver.define('getSetup', async ({ context }) => {
  requireAdminModule(context as ResolverContext);
  const [url, secret, settings] = await Promise.all([webTrigger.getUrl(HOOK_KEY), getWebhookSecret(), getSettings()]);
  return { url, secret, settings };
});
resolver.define('saveSettings', async ({ context, payload }) => {
  requireAdminModule(context as ResolverContext);
  return saveSettings(payload as Partial<Settings>);
});
resolver.define('rotateSecret', async ({ context }) => {
  requireAdminModule(context as ResolverContext);
  return { secret: await rotateWebhookSecret() };
});

export const ui = resolver.getDefinitions();

/* ---------- Confluence byline title ---------- */

export async function bylineProps(payload: Record<string, any>) {
  const ctx = payload?.context ?? payload;
  const pageId = ctx?.extension?.content?.id ?? ctx?.contentId;
  if (!pageId) return { title: 'Doc Drift' };
  try {
    const open = openFindings((await getDriftState(asApp(), String(pageId))).state).length;
    return open
      ? { title: `${open} stale`, tooltip: 'Doc Drift: recent code changes made parts of this page wrong. Click to review fixes.' }
      : { title: 'Docs current', tooltip: 'Doc Drift: no known drift from recent code changes.' };
  } catch {
    return { title: 'Doc Drift' };
  }
}

/* ---------- Rovo actions (also exposed as MCP tools) ---------- */

interface ActionPayload {
  context?: { accountId?: string; confluence?: { contentId?: string } };
  [input: string]: unknown;
}

const accountOf = (p: ActionPayload) => p.context?.accountId;
const input = (p: ActionPayload, name: string) => (typeof p[name] === 'string' ? (p[name] as string).trim() : '');

export async function listStaleDocsAction(payload: ActionPayload) {
  const spaceKey = input(payload, 'spaceKey') || undefined;
  const pages = await listStalePages(asApp(), spaceKey, 25);
  const visible = [];
  for (const p of pages) {
    if (!(await userCan(accountOf(payload), p.id, 'read'))) continue;
    const open = openFindings((await getDriftState(asApp(), p.id)).state);
    if (open.length) {
      visible.push({
        pageId: p.id,
        title: p.title,
        url: p.url,
        staleStatements: open.map((f) => ({ findingId: f.id, nowSays: f.quote, shouldSay: f.suggestion, why: f.problem, change: f.change.title })),
      });
    }
  }
  return { stalePages: visible.length, pages: visible };
}

export async function getPageDriftAction(payload: ActionPayload) {
  const pageId = input(payload, 'pageId') || payload.context?.confluence?.contentId;
  if (!pageId) return { error: 'Give a pageId, or ask from a Confluence page.' };
  if (!(await userCan(accountOf(payload), String(pageId), 'read'))) return { error: 'You do not have access to that page.' };
  const view = await pageDrift(asApp(), String(pageId));
  return {
    title: view.title,
    url: view.url,
    openFindings: view.open.map((f) => ({ findingId: f.id, nowSays: f.quote, shouldSay: f.suggestion, why: f.problem, change: f.change.title, changeUrl: f.change.url })),
  };
}

export async function applyDriftFixAction(payload: ActionPayload) {
  const pageId = input(payload, 'pageId');
  const findingId = input(payload, 'findingId');
  if (!pageId || !findingId) return { error: 'pageId and findingId are required.' };
  if (!(await userCan(accountOf(payload), pageId, 'update'))) return { error: 'You do not have permission to edit that page.' };
  return applyFix(asApp(), pageId, findingId, accountOf(payload)!);
}

export async function dismissDriftAction(payload: ActionPayload) {
  const pageId = input(payload, 'pageId');
  const findingId = input(payload, 'findingId');
  if (!pageId || !findingId) return { error: 'pageId and findingId are required.' };
  if (!(await userCan(accountOf(payload), pageId, 'update'))) return { error: 'You do not have permission to edit that page.' };
  return dismissFinding(asApp(), pageId, findingId, accountOf(payload)!);
}

export async function checkDiffAction(payload: ActionPayload) {
  const diff = input(payload, 'diff');
  if (!diff) return { error: 'Pass a unified diff (for example the output of git diff).' };
  if (!accountOf(payload)) return { error: 'No user context.' };
  const job = await enqueueCheck(
    { event: 'manual', merged: false, title: input(payload, 'title') || 'Local change', issueKeys: [], requestedBy: accountOf(payload) },
    diff,
  );
  return { jobId: job.id, next: 'Call get-drift-check with this jobId in about 20 seconds to get the result.' };
}

export async function getDriftCheckAction(payload: ActionPayload) {
  const job = await getJob(input(payload, 'jobId'));
  if (!job || job.change.requestedBy !== accountOf(payload)) return { error: 'Unknown jobId.' };
  if (job.status !== 'done') return { status: job.status, progress: job.progress, error: job.error, next: job.status === 'error' ? undefined : 'Not finished yet, try again shortly.' };
  const report = await reportFor(job, accountOf(payload));
  if (!report) return { status: job.status };
  return {
    status: 'done',
    staleStatements: countFindings(report),
    pagesChecked: report.pagesChecked,
    searchedFor: report.terms,
    pages: report.pages.map((p) => ({
      title: p.title,
      url: p.url,
      findings: p.findings.map((f) => ({ nowSays: f.quote, shouldSay: f.suggestion, why: f.problem, confidence: f.confidence })),
    })),
  };
}
