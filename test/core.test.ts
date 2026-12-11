import { describe, expect, it } from 'vitest';
import {
  extractIssueKeys,
  extractTerms,
  parseUnifiedDiff,
  relevantFiles,
  renderDiffForPrompt,
  searchTerms,
} from '../src/core/diff';
import {
  containsQuote,
  focusPageText,
  replaceInStorage,
  storageToText,
} from '../src/core/confluence-text';
import { analyzePage, buildMessages, parseFindings } from '../src/core/analysis';
import { buildCql, COMMENT_MARKER, renderPageComment, renderPrComment } from '../src/core/report';
import { DEMO_DIFF } from '../src/demo/content';

const DIFF = `diff --git a/src/server.js b/src/server.js
index 1111111..2222222 100644
--- a/src/server.js
+++ b/src/server.js
@@ -1,8 +1,8 @@
 const express = require('express');
-const RATE_LIMIT_PER_MIN = 100;
+const RATE_LIMIT_PER_MIN = 60;
-const apiKey = process.env.PAYMENTS_API_KEY;
+const apiKey = process.env.ACME_PAYMENTS_KEY;
 const app = express();
-app.post('/v1/charges', auth, createCharge);
+app.post('/v2/payments', auth, createPayment);
 app.listen(3000);
diff --git a/db/schema.sql b/db/schema.sql
index 3333333..4444444 100644
--- a/db/schema.sql
+++ b/db/schema.sql
@@ -1,3 +1,3 @@
--- old comment about charges
+-- payments table
 CREATE TABLE payments (id int);
 -- unchanged comment
diff --git a/scripts/deploy.sh b/scripts/deploy.sh
deleted file mode 100755
index 5555555..0000000
--- a/scripts/deploy.sh
+++ /dev/null
@@ -1,2 +0,0 @@
-#!/bin/sh
-npm run build -- --dry-run
diff --git a/package-lock.json b/package-lock.json
index 6666666..7777777 100644
--- a/package-lock.json
+++ b/package-lock.json
@@ -1 +1 @@
-"lockfileVersion": 2
+"lockfileVersion": 3
`;

describe('parseUnifiedDiff', () => {
  const files = parseUnifiedDiff(DIFF);

  it('splits files and tracks added and removed lines', () => {
    expect(files.map((f) => f.path)).toEqual(['src/server.js', 'db/schema.sql', 'scripts/deploy.sh', 'package-lock.json']);
    expect(files[0].removed).toContain("app.post('/v1/charges', auth, createCharge);");
    expect(files[0].added).toContain("app.post('/v2/payments', auth, createPayment);");
  });

  it('does not mistake a removed "-- comment" line for a file header', () => {
    expect(files[1].removed).toEqual(['-- old comment about charges']);
    expect(files[1].added).toEqual(['-- payments table']);
    expect(files[1].path).toBe('db/schema.sql');
  });

  it('detects deleted files', () => {
    expect(files[2].status).toBe('deleted');
    expect(files[2].removed).toHaveLength(2);
  });

  it('parses the demo PR exactly', () => {
    const demo = parseUnifiedDiff(DEMO_DIFF);
    expect(demo.map((f) => [f.path, f.status, f.removed.length, f.added.length])).toEqual([
      ['src/server.js', 'modified', 5, 5],
      ['src/payments.js', 'renamed', 7, 8],
      ['package.json', 'modified', 1, 1],
    ]);
    const terms = searchTerms(extractTerms(demo));
    expect(terms.slice(0, 4)).toEqual(['/v1/charges/:id/refund', '/v1/charges', 'PAYMENTS_API_KEY', '--dry-run']);
  });

  it('recovers when a hunk header has the wrong line count', () => {
    const broken = DIFF.replace('@@ -1,8 +1,8 @@', '@@ -1,40 +1,40 @@');
    expect(parseUnifiedDiff(broken).map((f) => f.path)).toEqual(['src/server.js', 'db/schema.sql', 'scripts/deploy.sh', 'package-lock.json']);
  });

  it('handles renames', () => {
    const renamed = parseUnifiedDiff(`diff --git a/docs/old.md b/docs/new.md
similarity index 90%
rename from docs/old.md
rename to docs/new.md
`);
    expect(renamed[0]).toMatchObject({ path: 'docs/new.md', oldPath: 'docs/old.md', status: 'renamed' });
  });

  it('drops lockfiles', () => {
    expect(relevantFiles(files).map((f) => f.path)).not.toContain('package-lock.json');
  });
});

describe('extractTerms', () => {
  const terms = extractTerms(parseUnifiedDiff(DIFF), 20);
  const byValue = Object.fromEntries(terms.map((t) => [t.value, t]));

  it('ranks removed routes, env vars and flags', () => {
    expect(byValue['/v1/charges']).toMatchObject({ kind: 'route', change: 'removed' });
    expect(byValue['PAYMENTS_API_KEY']).toMatchObject({ kind: 'env', change: 'removed' });
    expect(byValue['--dry-run']).toMatchObject({ kind: 'flag', change: 'removed' });
    expect(byValue['deploy.sh']).toMatchObject({ kind: 'file', change: 'removed' });
    expect(terms[0].change).toBe('removed');
  });

  it('marks terms on changed lines as modified', () => {
    expect(byValue['RATE_LIMIT_PER_MIN']).toMatchObject({ change: 'modified' });
  });

  it('keeps new terms out of the search set', () => {
    expect(byValue['/v2/payments']).toMatchObject({ change: 'added' });
    expect(searchTerms(terms)).not.toContain('/v2/payments');
    expect(searchTerms(terms)).toContain('/v1/charges');
  });

  it('ignores lockfile keys and stopwords', () => {
    expect(byValue['lockfileVersion']).toBeUndefined();
    expect(terms.some((t) => t.value === 'express')).toBe(false);
  });

  it('respects the max', () => {
    expect(extractTerms(parseUnifiedDiff(DIFF), 3)).toHaveLength(3);
  });
});

describe('renderDiffForPrompt', () => {
  it('includes relevant files and truncates', () => {
    const text = renderDiffForPrompt(parseUnifiedDiff(DIFF));
    expect(text).toContain('### src/server.js (modified)');
    expect(text).not.toContain('package-lock.json');
    const small = renderDiffForPrompt(parseUnifiedDiff(DIFF), 200, 100);
    expect(small).toContain('omitted');
  });
});

describe('extractIssueKeys', () => {
  it('finds Jira keys and skips look-alikes', () => {
    expect(extractIssueKeys('PAY-42: move to v2 payments, UTF-8 safe', 'feature/PAY-42-v2', 'fixes OPS-7')).toEqual([
      'PAY-42',
      'OPS-7',
    ]);
  });
});

describe('storageToText', () => {
  const storage = `<h2>Create a charge</h2><p>Send a POST request to <code>/v1/charges</code> with the amount &amp; currency.</p>
<ul><li>Limit: 100&nbsp;requests per minute</li><li>Key: <code>PAYMENTS_API_KEY</code></li></ul>
<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">bash</ac:parameter><ac:plain-text-body><![CDATA[curl -X POST https://api.acme.dev/v1/charges -d '{"amount": 500}' <<EOF]]></ac:plain-text-body></ac:structured-macro>
<table><tr><th>Name</th><th>Default</th></tr><tr><td>RATE_LIMIT</td><td>100</td></tr></table>`;
  const text = storageToText(storage);

  it('keeps headings, lists, entities and table cells', () => {
    expect(text).toContain('## Create a charge');
    expect(text).toContain('Send a POST request to /v1/charges with the amount & currency.');
    expect(text).toContain('- Limit: 100 requests per minute');
    expect(text).toContain('RATE_LIMIT | 100 |');
  });

  it('keeps code macro bodies intact, including angle brackets', () => {
    expect(text).toContain("curl -X POST https://api.acme.dev/v1/charges -d '{\"amount\": 500}' <<EOF");
    expect(text).not.toContain('bash');
  });
});

describe('quotes and focusing', () => {
  it('matches quotes ignoring whitespace, case, backticks and smart quotes', () => {
    expect(containsQuote('Set the  PAYMENTS_API_KEY\nvariable', 'set the `PAYMENTS_API_KEY` variable')).toBe(true);
    expect(containsQuote('It’s fast', "it's fast")).toBe(true);
    expect(containsQuote('abc', '')).toBe(false);
  });

  it('keeps paragraphs around matching terms on long pages', () => {
    const paras = Array.from({ length: 50 }, (_, i) => `Paragraph ${i} ${'filler '.repeat(20)}`);
    paras[30] = 'Use /v1/charges for card payments.';
    const focused = focusPageText(paras.join('\n\n'), ['/v1/charges'], 600);
    expect(focused).toContain('/v1/charges');
    expect(focused).toContain('Paragraph 29');
    expect(focused).not.toContain('Paragraph 5 ');
  });
});

describe('replaceInStorage', () => {
  it('replaces a unique sentence and encodes the replacement', () => {
    const out = replaceInStorage('<p>Limit is 100 per minute.</p>', 'Limit is 100 per minute.', 'Limit is 60 per minute & key.');
    expect(out).toBe('<p>Limit is 60 per minute &amp; key.</p>');
  });

  it('matches entity-encoded text', () => {
    expect(replaceInStorage('<p>amount &amp; currency</p>', 'amount & currency', 'amount_cents & currency')).toBe(
      '<p>amount_cents &amp; currency</p>',
    );
  });

  it('does not entity-encode inside code macro CDATA', () => {
    const storage = '<ac:plain-text-body><![CDATA[curl /v1/charges]]></ac:plain-text-body>';
    expect(replaceInStorage(storage, 'curl /v1/charges', 'curl /v2/payments -d a&b')).toBe(
      '<ac:plain-text-body><![CDATA[curl /v2/payments -d a&b]]></ac:plain-text-body>',
    );
  });

  it('returns null when the text is split by markup or ambiguous', () => {
    expect(replaceInStorage('<p>POST to <code>/v1/charges</code></p>', 'POST to /v1/charges', 'x')).toBeNull();
    expect(replaceInStorage('<p>a</p><p>a</p>', 'a', 'b')).toBeNull();
  });
});

const PAGE = `## Create a charge
Send a POST request to /v1/charges with amount and currency.
Requests are limited to 100 per minute per API key.
Set the PAYMENTS_API_KEY environment variable before starting the service.`;

describe('parseFindings', () => {
  const raw = '```json\n' + JSON.stringify({
    findings: [
      { quote: 'Send a POST request to /v1/charges with amount and currency.', problem: 'Route renamed.', suggestion: 'Send a POST request to /v2/payments with amount and currency.', confidence: 0.95 },
      { quote: 'Requests are limited to 100 per minute per API key.', problem: 'Limit lowered.', suggestion: 'Requests are limited to 60 per minute per API key.', confidence: '0.9' },
      { quote: 'This sentence is not on the page.', problem: 'x', suggestion: 'y', confidence: 0.99 },
      { quote: 'Set the PAYMENTS_API_KEY environment variable before starting the service.', problem: 'x', suggestion: 'Set the PAYMENTS_API_KEY environment variable before starting the service.', confidence: 0.9 },
      { quote: 'send a POST request to /v1/charges with amount and currency.', problem: 'dupe', suggestion: 'z', confidence: 0.9 },
      { quote: 'Requests are limited to 100 per minute per API key.', problem: 'low', suggestion: 'q', confidence: 0.2 },
      { quote: 'Requests are limited to 100 per minute per API key.', problem: 'over', suggestion: 'r', confidence: 7 },
    ],
  }) + '\n```';

  it('keeps anchored, changed, confident, unique findings', () => {
    const findings = parseFindings(raw, PAGE);
    expect(findings.map((f) => f.suggestion)).toEqual([
      'Send a POST request to /v2/payments with amount and currency.',
      'Requests are limited to 60 per minute per API key.',
    ]);
    expect(findings[1].confidence).toBe(0.9);
  });

  it('accepts a bare array and survives garbage', () => {
    expect(parseFindings('[{"quote":"Requests are limited to 100 per minute per API key.","suggestion":"60","problem":"p"}]', PAGE)).toHaveLength(1);
    expect(parseFindings('I could not find anything.', PAGE)).toEqual([]);
    expect(parseFindings('{"findings": [', PAGE)).toEqual([]);
  });

  it('runs end to end with an injected LLM', async () => {
    let seen = '';
    const findings = await analyzePage(
      async (m) => {
        seen = m.user;
        return '{"findings":[{"quote":"Requests are limited to 100 per minute per API key.","problem":"Limit lowered to 60.","suggestion":"Requests are limited to 60 per minute per API key.","confidence":0.92}]}';
      },
      { changeTitle: 'PAY-42 Move to v2', diffText: 'diff', pageTitle: 'Payments API', pageText: PAGE },
    );
    expect(seen).toContain('<page>');
    expect(findings).toHaveLength(1);
  });

  it('builds a prompt with both diff and page', () => {
    const m = buildMessages({ changeTitle: 'T', diffText: 'D', pageTitle: 'P', pageText: 'X' });
    expect(m.system).toContain('JSON only');
    expect(m.user).toContain('<diff>\nD\n</diff>');
  });
});

describe('buildCql', () => {
  it('builds exact-phrase OR clauses with escaping and spaces', () => {
    expect(buildCql(['/v1/charges', 'say "hi"'], ['DOCS'])).toBe(
      'type = page AND (text ~ "\\"/v1/charges\\"" OR text ~ "\\"say  hi\\"") AND space in ("DOCS")',
    );
    expect(buildCql([])).toBeNull();
  });
});

describe('renderPrComment', () => {
  const finding = { quote: 'Limit | 100', problem: 'Lowered', suggestion: 'Limit | 60', confidence: 0.9 };

  it('renders findings with escaped table cells and the marker', () => {
    const md = renderPrComment({
      changeTitle: 'PAY-42',
      terms: ['/v1/charges'],
      pagesChecked: 3,
      pages: [{ pageId: '1', title: 'Payments API', url: 'https://x/wiki/1', findings: [finding, finding] }],
    });
    expect(md.startsWith(COMMENT_MARKER)).toBe(true);
    expect(md).toContain('2 statements in 1 page will be wrong');
    expect(md).toContain('Limit \\| 100');
  });

  it('renders the clean case', () => {
    const md = renderPrComment({ changeTitle: 'x', terms: ['FOO_BAR'], pagesChecked: 2, pages: [] });
    expect(md).toContain('docs look current');
    expect(md).toContain('Checked 2 Confluence page(s)');
  });

  it('renders a storage-format page comment with escaping', () => {
    const body = renderPageComment(
      { pageId: '1', title: 'P', url: 'u', findings: [{ ...finding, quote: '<b>' }] },
      'PR #4',
      'https://github.com/a/b/pull/4',
    );
    expect(body).toContain('<a href="https://github.com/a/b/pull/4">PR #4</a>');
    expect(body).toContain('&lt;b&gt;');
  });
});
