/**
 * CQL building and report rendering. Pure functions.
 */

import type { StaleFinding } from './analysis';

function cqlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** CQL that finds pages mentioning any of the terms, as exact phrases. */
export function buildCql(terms: string[], spaceKeys: string[] = []): string | null {
  // Quotes and backslashes would need two levels of escaping (phrase inside a
  // CQL string). Code terms never need them, so drop them.
  const clean = terms.map((t) => t.replace(/["\\]/g, ' ').trim()).filter(Boolean);
  if (!clean.length) return null;
  const clauses = clean.map((t) => `text ~ "${cqlString(`"${t}"`)}"`);
  let cql = `type = page AND (${clauses.join(' OR ')})`;
  if (spaceKeys.length) cql += ` AND space in (${spaceKeys.map((k) => `"${cqlString(k)}"`).join(', ')})`;
  return cql;
}

export interface PageResult {
  pageId: string;
  title: string;
  url: string;
  findings: StaleFinding[];
}

export interface DriftReport {
  changeTitle: string;
  changeUrl?: string;
  terms: string[];
  pagesChecked: number;
  /** Pages with at least one finding. */
  pages: PageResult[];
}

export const COMMENT_MARKER = '<!-- doc-drift -->';

function cell(s: string, max = 220): string {
  const one = s.replace(/\s+/g, ' ').trim();
  const cut = one.length > max ? `${one.slice(0, max - 3)}...` : one;
  return cut.replace(/\|/g, '\\|');
}

export function countFindings(report: DriftReport): number {
  return report.pages.reduce((n, p) => n + p.findings.length, 0);
}

/** Markdown for the PR comment. The marker lets the Action update its own comment. */
export function renderPrComment(report: DriftReport): string {
  const n = countFindings(report);
  const lines: string[] = [COMMENT_MARKER];
  const termList = report.terms.slice(0, 8).map((t) => `\`${t}\``).join(', ');

  if (n === 0) {
    lines.push('### Doc Drift: docs look current');
    lines.push('');
    lines.push(
      report.pagesChecked
        ? `Checked ${report.pagesChecked} Confluence page(s) that mention ${termList}. Nothing in them is contradicted by this change.`
        : termList
          ? `No Confluence pages mention ${termList}.`
          : 'This change has no terms that documentation would mention.',
    );
    return lines.join('\n');
  }

  const pageWord = report.pages.length === 1 ? 'page' : 'pages';
  const stmtWord = n === 1 ? 'statement' : 'statements';
  lines.push(`### Doc Drift: ${n} ${stmtWord} in ${report.pages.length} ${pageWord} will be wrong after this change`);
  lines.push('');
  for (const page of report.pages) {
    lines.push(`**[${page.title}](${page.url})**`);
    lines.push('');
    lines.push('| Now says | Should say | Why |');
    lines.push('| --- | --- | --- |');
    for (const f of page.findings) {
      lines.push(`| ${cell(f.quote)} | ${cell(f.suggestion)} | ${cell(f.problem, 160)} |`);
    }
    lines.push('');
  }
  lines.push(
    `<sub>Checked ${report.pagesChecked} page(s) mentioning ${termList}. When this merges, Doc Drift flags these pages in Confluence and the fixes can be applied from Rovo.</sub>`,
  );
  return lines.join('\n');
}

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Confluence storage-format body for a footer comment on one page. */
export function renderPageComment(page: PageResult, changeTitle: string, changeUrl?: string): string {
  const source = changeUrl ? `<a href="${xml(changeUrl)}">${xml(changeTitle)}</a>` : xml(changeTitle);
  const items = page.findings
    .map(
      (f) =>
        `<li><p><strong>Now says:</strong> ${xml(f.quote)}</p>` +
        `<p><strong>Should say:</strong> ${xml(f.suggestion)}</p>` +
        `<p><strong>Why:</strong> ${xml(f.problem)}</p></li>`,
    )
    .join('');
  return `<p>Doc Drift: this page is out of date after ${source}.</p><ol>${items}</ol>`;
}
