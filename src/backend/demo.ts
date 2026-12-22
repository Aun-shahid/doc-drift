import { route } from '@forge/api';
import { DEMO_PAGES } from '../demo/content';
import { emptyState } from '../core/state';
import { createPage, deleteDocDriftComments, getDriftState, getPage, listSpaces, type Requester, saveDriftState, updatePageBody } from './confluence';
import { rememberSamplePages } from './store';

export interface SeedResult {
  created: string[];
  reset: string[];
  skipped: string[];
}

/** Looks the page up directly, not through search, so a page created a moment ago is still found. */
async function findPageId(r: Requester, spaceId: string, title: string): Promise<string | undefined> {
  const res = await r.requestConfluence(route`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&status=current&limit=25`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return undefined;
  const data = (await res.json()) as { results: Array<{ id: string; title: string }> };
  return data.results.find((p) => p.title === title)?.id;
}

/**
 * Creates the sample pages in a space. With reset, pages that already exist are
 * put back to their original text and their drift is cleared, ready for another run.
 */
export async function seedDemoPages(r: Requester, spaceKey: string, reset = false): Promise<SeedResult> {
  const space = (await listSpaces(r)).find((s) => s.key === spaceKey);
  if (!space) throw new Error(`Space ${spaceKey} not found.`);
  const result: SeedResult = { created: [], reset: [], skipped: [] };
  const ids: string[] = [];

  for (const demo of DEMO_PAGES) {
    const existingId = await findPageId(r, space.id, demo.title);
    if (!existingId) {
      ids.push((await createPage(r, space.id, demo.title, demo.storage)).id);
      result.created.push(demo.title);
      continue;
    }
    ids.push(existingId);
    if (!reset) {
      result.skipped.push(demo.title);
      continue;
    }
    const page = await getPage(r, existingId);
    if (page.storage !== demo.storage) await updatePageBody(r, page, demo.storage, 'Doc Drift: reset sample page');
    const stored = await getDriftState(r, existingId);
    if (stored.propertyId) await saveDriftState(r, existingId, stored, emptyState());
    await deleteDocDriftComments(r, existingId);
    result.reset.push(demo.title);
  }
  await rememberSamplePages(ids);
  return result;
}

