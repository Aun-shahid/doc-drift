// Doc Drift GitHub Action. No dependencies: uses Node's built-in fetch.
// Sends the change's diff to the Doc Drift Forge app, waits for the analysis,
// then posts (or updates) one PR comment, or writes a job summary on push.

import { appendFileSync, readFileSync } from 'node:fs';

const MARKER = '<!-- doc-drift -->';
const MAX_DIFF_BYTES = 200_000;

const input = (name, fallback = '') => (process.env[`INPUT_${name.toUpperCase()}`] ?? fallback).trim();
const env = process.env;

function log(msg) {
  console.log(`[doc-drift] ${msg}`);
}

function setOutput(name, value) {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function summary(markdown) {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gh(path, { token, accept = 'application/vnd.github+json', method = 'GET', body } = {}) {
  const api = env.GITHUB_API_URL || 'https://api.github.com';
  const res = await fetch(`${api}${path}`, {
    method,
    headers: {
      accept,
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path} failed: ${res.status} ${await res.text()}`);
  return accept.includes('diff') ? res.text() : res.status === 204 ? null : res.json();
}

function capDiff(diff) {
  if (Buffer.byteLength(diff) <= MAX_DIFF_BYTES) return diff;
  log(`Diff is large, sending the first ${MAX_DIFF_BYTES} bytes.`);
  return Buffer.from(diff).subarray(0, MAX_DIFF_BYTES).toString('utf8');
}

/** Builds the change description from the GitHub event. Returns null when there is nothing to check. */
async function describeChange(token) {
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const repo = env.GITHUB_REPOSITORY;
  const server = env.GITHUB_SERVER_URL || 'https://github.com';

  if (event.pull_request) {
    const pr = event.pull_request;
    const diff = await gh(`/repos/${repo}/pulls/${pr.number}`, { token, accept: 'application/vnd.github.v3.diff' });
    return {
      event: 'pull_request',
      merged: false,
      repo,
      number: pr.number,
      title: `#${pr.number} ${pr.title}`,
      url: pr.html_url,
      ref: pr.head.ref,
      sha: pr.head.sha,
      text: [pr.title, pr.head.ref, pr.body ?? ''].join('\n'),
      diff,
    };
  }

  if (env.GITHUB_EVENT_NAME === 'push') {
    if (!event.before || /^0+$/.test(event.before) || event.deleted) {
      log('New or deleted branch, nothing to compare.');
      return null;
    }
    const diff = await gh(`/repos/${repo}/compare/${event.before}...${event.after}`, {
      token,
      accept: 'application/vnd.github.v3.diff',
    });
    const head = event.head_commit ?? {};
    const lines = (head.message ?? '').split('\n').map((l) => l.trim());
    const firstLine = lines[0] ?? '';
    // Merge commits ("Merge pull request #1 from ...") carry the PR title on a later line.
    // Squash merges end with "(#1)". Either way, name and link the pull request.
    const merge = /^Merge pull request #(\d+)/.exec(firstLine);
    const squash = /\(#(\d+)\)$/.exec(firstLine);
    const prNumber = merge?.[1] ?? squash?.[1];
    const prTitle = merge ? lines.slice(1).find(Boolean) ?? firstLine : firstLine.replace(/\s*\(#\d+\)$/, '');
    return {
      event: 'push',
      // A push to the default branch means the change has shipped.
      merged: event.ref === `refs/heads/${event.repository?.default_branch}`,
      repo,
      title: prNumber ? `#${prNumber} ${prTitle}` : `${event.after.slice(0, 7)} ${firstLine}`.trim(),
      url: prNumber ? `${server}/${repo}/pull/${prNumber}` : event.compare || `${server}/${repo}/commit/${event.after}`,
      ref: event.ref.replace('refs/heads/', ''),
      sha: event.after,
      text: (event.commits ?? []).map((c) => c.message).join('\n'),
      diff,
    };
  }

  log(`Event "${env.GITHUB_EVENT_NAME}" is not supported. Use pull_request or push.`);
  return null;
}

async function callDocDrift(url, secret, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-docdrift-secret': secret },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Doc Drift returned ${res.status}: ${text.slice(0, 300)}`);
  }
  if (!res.ok) throw new Error(`Doc Drift returned ${res.status}: ${json.error ?? text.slice(0, 300)}`);
  return json;
}

async function waitForResult(url, secret, jobId, timeoutSeconds) {
  const deadline = Date.now() + timeoutSeconds * 1000;
  let delay = 3000;
  while (Date.now() < deadline) {
    await sleep(delay);
    const job = await callDocDrift(url, secret, { action: 'status', jobId });
    if (job.status === 'done') return job;
    if (job.status === 'error') throw new Error(`Doc Drift analysis failed: ${job.error ?? 'unknown error'}`);
    log(`Analysis ${job.status}${job.progress ? ` (${job.progress})` : ''}...`);
    delay = Math.min(delay * 1.5, 15000);
  }
  throw new Error(`Timed out after ${timeoutSeconds}s waiting for Doc Drift.`);
}

async function upsertPrComment(token, repo, number, body) {
  let existing;
  for (let page = 1; page <= 10 && !existing; page++) {
    const comments = await gh(`/repos/${repo}/issues/${number}/comments?per_page=100&page=${page}`, { token });
    existing = comments.find((c) => c.body?.startsWith(MARKER));
    if (comments.length < 100) break;
  }
  if (existing) {
    await gh(`/repos/${repo}/issues/comments/${existing.id}`, { token, method: 'PATCH', body: { body } });
    log(`Updated comment ${existing.html_url}`);
  } else {
    const created = await gh(`/repos/${repo}/issues/${number}/comments`, { token, method: 'POST', body: { body } });
    log(`Posted comment ${created.html_url}`);
  }
}

async function main() {
  const url = input('url');
  const secret = input('secret');
  const token = input('github-token');
  const failOnDrift = input('fail-on-drift', 'false') === 'true';
  const timeoutSeconds = Number(input('timeout-seconds', '600')) || 600;
  if (!url || !secret) throw new Error('Inputs "url" and "secret" are required.');

  const change = await describeChange(token);
  if (!change) return;
  if (!change.diff.trim()) {
    log('Empty diff, nothing to check.');
    return;
  }

  const { diff, ...meta } = change;
  log(`Checking ${meta.title} (${Buffer.byteLength(diff)} bytes of diff)`);
  const queued = await callDocDrift(url, secret, { action: 'check', ...meta, diff: capDiff(diff) });
  const result = await waitForResult(url, secret, queued.jobId, timeoutSeconds);

  const findings = result.findings ?? 0;
  setOutput('findings', findings);
  summary(result.comment);
  if (change.event === 'pull_request') await upsertPrComment(token, change.repo, change.number, result.comment);
  log(findings ? `${findings} stale statement(s) found.` : 'Docs look current.');

  if (failOnDrift && findings > 0) {
    console.log(`::error title=Doc Drift::${findings} documentation statement(s) will be wrong after this change.`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  // An outage should not block merges unless the team opted into a hard gate.
  const strict = input('fail-on-drift', 'false') === 'true';
  console.log(`::${strict ? 'error' : 'warning'} title=Doc Drift::${err.message}`);
  if (strict) process.exitCode = 1;
});
