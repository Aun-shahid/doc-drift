import api, { route } from '@forge/api';
import { emptyState, type PageDriftState, STALE_LABEL, openFindings } from '../core/state';

/** asApp() for background work, asUser() inside the UI so permissions apply. */
export type Requester = ReturnType<typeof api.asApp>;
export const asApp = (): Requester => api.asApp();
export const asUser = (): Requester => api.asUser();

const PROPERTY_KEY = 'doc-drift';

async function call<T>(r: Requester, path: ReturnType<typeof route>, init?: { method?: string; body?: string }, what = 'Confluence request'): Promise<T> {
  const res = await r.requestConfluence(path, {
    method: init?.method ?? 'GET',
    body: init?.body,
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!res.ok) throw new Error(`${what} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export interface PageRef {
  id: string;
  title: string;
  url: string;
}

export interface Page extends PageRef {
  version: number;
  storage: string;
  spaceId?: string;
}

interface SearchResponse {
  results: Array<{ content?: { id: string; type: string; title: string; _links?: { webui?: string } }; title?: string; url?: string }>;
  _links?: { base?: string };
}

export async function searchPages(r: Requester, cql: string, limit = 10): Promise<PageRef[]> {
  const data = await call<SearchResponse>(r, route`/wiki/rest/api/search?cql=${cql}&limit=${String(limit)}`, undefined, 'Search');
  const base = data._links?.base ?? '';
  return data.results
    .filter((x) => x.content?.type === 'page')
    .map((x) => ({ id: x.content!.id, title: x.content!.title, url: `${base}${x.content!._links?.webui ?? x.url ?? ''}` }));
}

interface PageResponse {
  id: string;
  title: string;
  spaceId?: string;
  version: { number: number };
  body?: { storage?: { value: string } };
  _links?: { webui?: string; base?: string };
}

export async function getPage(r: Requester, id: string): Promise<Page> {
  const p = await call<PageResponse>(r, route`/wiki/api/v2/pages/${id}?body-format=storage`, undefined, `Reading page ${id}`);
  return {
    id: p.id,
    title: p.title,
    spaceId: p.spaceId,
    version: p.version.number,
    storage: p.body?.storage?.value ?? '',
    url: `${p._links?.base ?? ''}${p._links?.webui ?? ''}`,
  };
}

export async function updatePageBody(r: Requester, page: Page, storage: string, message: string): Promise<void> {
  await call(
    r,
    route`/wiki/api/v2/pages/${page.id}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        id: page.id,
        status: 'current',
        title: page.title,
        body: { representation: 'storage', value: storage },
        version: { number: page.version + 1, message },
      }),
    },
    `Updating page ${page.id}`,
  );
}

export async function addFooterComment(r: Requester, pageId: string, storage: string): Promise<void> {
  await call(
    r,
    route`/wiki/api/v2/footer-comments`,
    { method: 'POST', body: JSON.stringify({ pageId, body: { representation: 'storage', value: storage } }) },
    `Commenting on page ${pageId}`,
  );
}

/** Removes footer comments Doc Drift left on a page (used when resetting the sample pages). */
export async function deleteDocDriftComments(r: Requester, pageId: string): Promise<number> {
  const data = await call<{ results: Array<{ id: string; body?: { storage?: { value?: string } } }> }>(
    r,
    route`/wiki/api/v2/pages/${pageId}/footer-comments?body-format=storage&limit=100`,
    undefined,
    'Listing comments',
  );
  const ours = data.results.filter((c) => c.body?.storage?.value?.includes('Doc Drift: this page is out of date'));
  for (const c of ours) {
    const res = await r.requestConfluence(route`/wiki/api/v2/footer-comments/${c.id}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`Deleting comment ${c.id} failed: ${res.status}`);
  }
  return ours.length;
}

interface PropertyResponse {
  results: Array<{ id: string; key: string; value: PageDriftState; version: { number: number } }>;
}

export interface StoredState {
  state: PageDriftState;
  propertyId?: string;
  version?: number;
}

export async function getDriftState(r: Requester, pageId: string): Promise<StoredState> {
  const data = await call<PropertyResponse>(r, route`/wiki/api/v2/pages/${pageId}/properties?key=${PROPERTY_KEY}`, undefined, 'Reading drift state');
  const prop = data.results[0];
  return prop ? { state: prop.value, propertyId: prop.id, version: prop.version.number } : { state: emptyState() };
}

/** Saves the state and keeps the stale label in sync with open findings. */
export async function saveDriftState(r: Requester, pageId: string, stored: StoredState, state: PageDriftState): Promise<void> {
  if (stored.propertyId) {
    await call(
      r,
      route`/wiki/api/v2/pages/${pageId}/properties/${stored.propertyId}`,
      { method: 'PUT', body: JSON.stringify({ key: PROPERTY_KEY, value: state, version: { number: (stored.version ?? 1) + 1 } }) },
      'Saving drift state',
    );
  } else {
    await call(r, route`/wiki/api/v2/pages/${pageId}/properties`, { method: 'POST', body: JSON.stringify({ key: PROPERTY_KEY, value: state }) }, 'Saving drift state');
  }
  await setStaleLabel(r, pageId, openFindings(state).length > 0);
}

async function setStaleLabel(r: Requester, pageId: string, stale: boolean): Promise<void> {
  if (stale) {
    await call(r, route`/wiki/rest/api/content/${pageId}/label`, { method: 'POST', body: JSON.stringify([{ prefix: 'global', name: STALE_LABEL }]) }, 'Adding label');
    return;
  }
  const res = await r.requestConfluence(route`/wiki/rest/api/content/${pageId}/label/${STALE_LABEL}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`Removing label failed: ${res.status}`);
}

/** Pages currently flagged as stale, optionally in one space. */
export async function listStalePages(r: Requester, spaceKey?: string, limit = 25): Promise<PageRef[]> {
  const cql = `label = "${STALE_LABEL}" AND type = page${spaceKey ? ` AND space = "${spaceKey.replace(/"/g, '')}"` : ''} ORDER BY lastmodified DESC`;
  return searchPages(r, cql, limit);
}

/**
 * Checks what a user may do with a page. Rovo actions and MCP tools run as the
 * app, so they must not reveal or edit pages the caller cannot.
 */
export async function userCan(accountId: string | undefined, pageId: string, operation: 'read' | 'update'): Promise<boolean> {
  if (!accountId) return false;
  const res = await asApp().requestConfluence(route`/wiki/rest/api/content/${pageId}/permission/check`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject: { type: 'user', identifier: accountId }, operation }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { hasPermission?: boolean };
  return data.hasPermission === true;
}

export async function createPage(r: Requester, spaceId: string, title: string, storage: string): Promise<PageRef> {
  const p = await call<PageResponse>(
    r,
    route`/wiki/api/v2/pages`,
    { method: 'POST', body: JSON.stringify({ spaceId, status: 'current', title, body: { representation: 'storage', value: storage } }) },
    `Creating page "${title}"`,
  );
  return { id: p.id, title: p.title, url: `${p._links?.base ?? ''}${p._links?.webui ?? ''}` };
}

/**
 * All current spaces, personal ones last. No type filter: newer sites create
 * spaces as "collaboration" or "knowledge_base" instead of "global".
 */
export async function listSpaces(r: Requester): Promise<Array<{ id: string; key: string; name: string }>> {
  const data = await call<{ results: Array<{ id: string; key: string; name: string; type?: string }> }>(r, route`/wiki/api/v2/spaces?limit=100&status=current`, undefined, 'Listing spaces');
  const personalLast = (s: { type?: string }) => (s.type === 'personal' ? 1 : 0);
  return [...data.results].sort((a, b) => personalLast(a) - personalLast(b)).map(({ id, key, name }) => ({ id, key, name }));
}
