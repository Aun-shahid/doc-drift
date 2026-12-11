import { route } from '@forge/api';
import { DEMO_PAGES } from '../demo/content';
import { emptyState } from '../core/state';
import { createPage, deleteDocDriftComments, getDriftState, getPage, listSpaces, type Requester, saveDriftState, updatePageBody } from './confluence';

export interface SeedResult {
  created: string[];
  reset: string[];
  skipped: string[];
}

async function findPageId(r: Requester, spaceKey: string, title: string): Promise<string | undefined> {
  const cql = `type = page AND space = "${spaceKey.replace(/"/g, '')}" AND title = "${title.replace(/"/g, '')}"`;
  const res = await r.requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=1`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return undefined;
  const data = (await res.json()) as { results: Array<{ content?: { id: string } }> };
  return data.results[0]?.content?.id;
}

/**
 * Creates the sample pages in a space. With reset, pages that already exist are
 * put back to their original text and their drift is cleared, ready for another run.
 */
export async function seedDemoPages(r: Requester, spaceKey: string, reset = false): Promise<SeedResult> {
  const space = (await listSpaces(r)).find((s) => s.key === spaceKey);
  if (!space) throw new Error(`Space ${spaceKey} not found.`);
  const result: SeedResult = { created: [], reset: [], skipped: [] };

  for (const demo of DEMO_PAGES) {
    const existingId = await findPageId(r, spaceKey, demo.title);
    if (!existingId) {
      await createPage(r, space.id, demo.title, demo.storage);
      result.created.push(demo.title);
      continue;
    }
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
  return result;
}

