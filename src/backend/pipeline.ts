import { Queue } from '@forge/events';
import { analyzePage } from '../core/analysis';
import { focusPageText, replaceInStorage, storageToText } from '../core/confluence-text';
import { extractTerms, parseUnifiedDiff, renderDiffForPrompt, searchTerms } from '../core/diff';
import { buildCql, countFindings, type DriftReport, type PageResult, renderPageComment, renderPrComment } from '../core/report';
import { type ChangeRef, mergeFindings, openFindings, reconcileWithPage, resolveFinding, type StoredFinding } from '../core/state';
import {
  addFooterComment,
  asApp,
  getDriftState,
  getPage,
  type PageRef,
  type Requester,
  saveDriftState,
  searchPages,
  updatePageBody,
  userCan,
} from './confluence';
import { commentOnIssue, existingIssueKeys, recordIssueDrift } from './jira';
import { forgeLlm } from './llm';
import { type ChangeMeta, createJob, getDiff, getJob, getSettings, type Job, updateJob } from './store';

const queue = new Queue({ key: 'drift-queue' });

export async function enqueueCheck(change: ChangeMeta, diff: string): Promise<Job> {
  const job = await createJob(change, diff);
  await queue.push({ body: { jobId: job.id } });
  return job;
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

function changeRef(change: ChangeMeta): ChangeRef {
  return { title: change.title, url: change.url, repo: change.repo, sha: change.sha, issueKeys: change.issueKeys };
}

export async function runJob(jobId: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job || job.status === 'done') return; // retries are safe
  await updateJob(jobId, { status: 'running', progress: 'finding related pages' });

  try {
    const settings = await getSettings();
    const files = parseUnifiedDiff((await getDiff(jobId)) ?? '');
    const terms = searchTerms(extractTerms(files));
    const cql = buildCql(terms.slice(0, 10), settings.spaceKeys);
    const found = cql ? await searchPages(asApp(), cql, settings.maxPages) : [];
    // Pages search hasn't indexed yet (the sample pages right after they're created).
    const extra = (job.change.extraPageIds ?? []).filter((id) => !found.some((p) => p.id === id));
    const candidates: Array<PageRef & { extra?: boolean }> = [...found, ...extra.map((id) => ({ id, title: id, url: '', extra: true }))];
    const diffText = renderDiffForPrompt(files);
    const llm = forgeLlm(settings.model);

    const results: Array<PageResult | undefined> = [];
    const warnings: string[] = [];
    let checked = 0;
    await mapLimit(candidates, 3, async (ref, i) => {
      try {
        const page = await getPage(asApp(), ref.id);
        const pageText = focusPageText(storageToText(page.storage), terms);
        const findings = await analyzePage(
          llm,
          { changeTitle: job.change.title, diffText, pageTitle: page.title, pageText },
          settings.minConfidence,
        );
        if (findings.length) results[i] = { pageId: page.id, title: page.title, url: page.url || ref.url, findings };
      } catch (err) {
        // A remembered sample page may have been deleted since; that's not worth a warning.
        if (!ref.extra) warnings.push(`${ref.title}: ${(err as Error).message}`);
      }
      checked++;
      await updateJob(jobId, { progress: `checked ${checked} of ${candidates.length} pages` });
    });

    const pages = results.filter((p): p is PageResult => Boolean(p));
    const report: DriftReport = { changeTitle: job.change.title, changeUrl: job.change.url, terms, pagesChecked: candidates.length, pages };
    if (job.change.merged && pages.length) warnings.push(...(await flagShippedDrift(job.change, pages, settings)));
    if (warnings.length) console.warn(`Job ${jobId} warnings:\n${warnings.join('\n')}`);

    await updateJob(jobId, {
      status: 'done',
      progress: undefined,
      report,
      comment: renderPrComment(report),
      findings: countFindings(report),
      finishedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error(`Job ${jobId} failed`, err);
    await updateJob(jobId, { status: 'error', error: (err as Error).message, finishedAt: new Date().toISOString() });
  }
}

/** The change has shipped: record drift on each page and on the linked Jira issues. */
async function flagShippedDrift(
  change: ChangeMeta,
  pages: PageResult[],
  settings: { commentOnPages: boolean; commentOnJira: boolean },
): Promise<string[]> {
  const warnings: string[] = [];
  const ref = changeRef(change);
  for (const page of pages) {
    try {
      // Checks started by a person only flag pages that person could edit.
      if (change.requestedBy && !(await userCan(change.requestedBy, page.pageId, 'update'))) continue;
      const stored = await getDriftState(asApp(), page.pageId);
      await saveDriftState(asApp(), page.pageId, stored, mergeFindings(stored.state, page.findings, ref));
      if (settings.commentOnPages) await addFooterComment(asApp(), page.pageId, renderPageComment(page, change.title, change.url));
    } catch (err) {
      warnings.push(`Flagging ${page.title}: ${(err as Error).message}`);
    }
  }

  for (const key of await existingIssueKeys(change.issueKeys)) {
    try {
      await recordIssueDrift(key, {
        change: { title: change.title, url: change.url },
        pages: pages.map((p) => ({ pageId: p.pageId, title: p.title, url: p.url, findings: p.findings.length })),
        updatedAt: new Date().toISOString(),
      });
      if (settings.commentOnJira) await commentOnIssue(key, pages, change);
    } catch (err) {
      warnings.push(`Updating ${key}: ${(err as Error).message}`);
    }
  }
  return warnings;
}

/** A job's report with only the pages this person can read. */
export async function reportFor(job: Job, accountId: string | undefined): Promise<DriftReport | undefined> {
  if (!job.report) return undefined;
  const allowed = await Promise.all(job.report.pages.map((p) => userCan(accountId, p.pageId, 'read')));
  return { ...job.report, pages: job.report.pages.filter((_, i) => allowed[i]) };
}

export interface PageDriftView {
  pageId: string;
  title: string;
  url: string;
  open: StoredFinding[];
  resolved: StoredFinding[];
}

/** Current drift for a page. Auto-closes findings someone already fixed by hand. */
export async function pageDrift(r: Requester, pageId: string): Promise<PageDriftView> {
  const [stored, page] = await Promise.all([getDriftState(r, pageId), getPage(r, pageId)]);
  let state = stored.state;
  if (openFindings(state).length) {
    const rec = reconcileWithPage(state, storageToText(page.storage));
    if (rec.changed) {
      await saveDriftState(r, pageId, stored, rec.state);
      state = rec.state;
    }
  }
  return {
    pageId,
    title: page.title,
    url: page.url,
    open: openFindings(state),
    resolved: state.findings.filter((f) => f.status !== 'open').slice(-10).reverse(),
  };
}

export interface FixResult {
  applied: boolean;
  message: string;
}

/** Replaces the stale sentence with the suggestion and closes the finding. */
export async function applyFix(r: Requester, pageId: string, findingId: string, by: string): Promise<FixResult> {
  const stored = await getDriftState(r, pageId);
  const finding = stored.state.findings.find((f) => f.id === findingId);
  if (!finding || finding.status !== 'open') return { applied: false, message: 'That finding is already resolved.' };

  const page = await getPage(r, pageId);
  const updated = replaceInStorage(page.storage, finding.quote, finding.suggestion);
  if (!updated) {
    return {
      applied: false,
      message: `The sentence is split across formatting, so it can't be replaced automatically. Edit the page and change "${finding.quote}" to "${finding.suggestion}".`,
    };
  }
  await updatePageBody(r, page, updated, `Doc Drift: ${finding.problem}`.slice(0, 250));
  await saveDriftState(r, pageId, stored, resolveFinding(stored.state, findingId, 'fixed', by).state);
  return { applied: true, message: `Updated "${page.title}": "${finding.suggestion}"` };
}

export async function dismissFinding(r: Requester, pageId: string, findingId: string, by: string): Promise<FixResult> {
  const stored = await getDriftState(r, pageId);
  const { state, finding } = resolveFinding(stored.state, findingId, 'dismissed', by);
  if (!finding) return { applied: false, message: 'That finding is already resolved.' };
  await saveDriftState(r, pageId, stored, state);
  return { applied: true, message: 'Dismissed. Doc Drift will not raise this sentence again for this change.' };
}
