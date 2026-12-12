import api, { route } from '@forge/api';
import type { PageResult } from '../core/report';

export interface IssueDriftSummary {
  change: { title: string; url?: string };
  pages: Array<{ pageId: string; title: string; url: string; findings: number }>;
  updatedAt: string;
}

const PROPERTY_KEY = 'doc-drift';

async function jira(path: ReturnType<typeof route>, init: { method?: string; body?: unknown } = {}) {
  return api.asApp().requestJira(path, {
    method: init.method ?? 'GET',
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
}

export async function listProjects(): Promise<Array<{ key: string; name: string; type: string }>> {
  const res = await jira(route`/rest/api/3/project/search?maxResults=50`);
  if (!res.ok) throw new Error(`Listing projects failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { values: Array<{ key: string; name: string; projectTypeKey: string }> };
  return data.values.map((p) => ({ key: p.key, name: p.name, type: p.projectTypeKey }));
}

export async function createIssue(projectKey: string, summary: string, description: string): Promise<{ key: string }> {
  const fields: Record<string, unknown> = { project: { key: projectKey }, summary, issuetype: { name: 'Task' } };
  if (description) fields.description = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: description }] }] };
  const res = await jira(route`/rest/api/3/issue`, { method: 'POST', body: { fields } });
  if (!res.ok) throw new Error(`Creating issue failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return { key: ((await res.json()) as { key: string }).key };
}

/** Keeps only keys that exist. Fails soft when the app is not installed in Jira. */
export async function existingIssueKeys(keys: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const key of keys.slice(0, 5)) {
    try {
      const res = await jira(route`/rest/api/3/issue/${key}?fields=summary`);
      if (res.ok) out.push(key);
    } catch {
      // Jira not installed on this site, or no access: skip.
    }
  }
  return out;
}

function adfText(text: string, href?: string) {
  return href ? { type: 'text', text, marks: [{ type: 'link', attrs: { href } }] } : { type: 'text', text };
}

/** Comment on the issue listing the pages its change made stale. */
export async function commentOnIssue(key: string, pages: PageResult[], change: { title: string; url?: string }): Promise<void> {
  const total = pages.reduce((n, p) => n + p.findings.length, 0);
  const body = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          adfText(`Doc Drift: ${total} statement(s) in ${pages.length} Confluence page(s) went out of date with `),
          adfText(change.title, change.url),
          adfText('.'),
        ],
      },
      {
        type: 'bulletList',
        content: pages.map((p) => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [adfText(p.title, p.url), adfText(` (${p.findings.length} to fix)`)] }],
        })),
      },
    ],
  };
  const res = await jira(route`/rest/api/3/issue/${key}/comment`, { method: 'POST', body: { body } });
  if (!res.ok) throw new Error(`Commenting on ${key} failed: ${res.status}`);
}

export async function getIssueDrift(key: string): Promise<IssueDriftSummary[]> {
  const res = await jira(route`/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Reading ${key} drift failed: ${res.status}`);
  const data = (await res.json()) as { value?: { changes?: IssueDriftSummary[] } };
  return data.value?.changes ?? [];
}

/** Removes Doc Drift's comments and drift record from an issue. Used to reset the demo issue. */
export async function clearIssueDrift(key: string): Promise<{ deletedComments: number }> {
  const res = await jira(route`/rest/api/3/issue/${key}/comment?maxResults=100&expand=renderedBody`);
  if (!res.ok) throw new Error(`Listing ${key} comments failed: ${res.status}`);
  const data = (await res.json()) as { comments: Array<{ id: string; renderedBody?: string }> };
  let deletedComments = 0;
  for (const c of data.comments) {
    if (!c.renderedBody?.includes('Doc Drift:')) continue;
    const del = await jira(route`/rest/api/3/issue/${key}/comment/${c.id}`, { method: 'DELETE' });
    if (del.ok) deletedComments++;
  }
  const prop = await jira(route`/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`, { method: 'DELETE' });
  if (!prop.ok && prop.status !== 404) throw new Error(`Clearing ${key} drift failed: ${prop.status}`);
  return { deletedComments };
}

/** Records the drift on the issue so the Jira panel can show it. Newest first, last 10 changes. */
export async function recordIssueDrift(key: string, summary: IssueDriftSummary): Promise<void> {
  const changes = [summary, ...(await getIssueDrift(key)).filter((c) => c.change.url !== summary.change.url)].slice(0, 10);
  const res = await jira(route`/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`, { method: 'PUT', body: { changes } });
  if (!res.ok) throw new Error(`Saving ${key} drift failed: ${res.status}`);
}
