# Demo video script (about 3 minutes)

Before recording, ask Claude to reset the sample pages (operator "seed" with reset) so they start unflagged. Have these tabs open:

1. https://github.com/Aun-shahid/acme-payments-demo/pull/1 (the PR, with the Doc Drift comment)
2. https://one-atlas-eavx.atlassian.net/wiki/spaces/ENGS/pages/3538946/Payments+API+guide
3. https://one-atlas-eavx.atlassian.net/browse/PLAT-33510

## 0:00 The problem (20 s)

Show the Payments API guide page.
> "This is our Payments API guide. It's correct today. Watch what happens to it when this pull request merges."

## 0:20 The pull request (40 s)

Switch to the PR tab. Scroll the diff briefly: `/v1/charges` becomes `/v2/payments`, `PAYMENTS_API_KEY` is renamed, the rate limit drops from 100 to 60.
> "A normal change. Code review would pass it. But Doc Drift already checked it against Confluence."

Scroll to the Doc Drift comment.
> "Eleven sentences in two pages will be wrong after this merges. For each one: what it says now, what it should say, and why. It even caught the curl example and the env var in the auth header. And notice what it didn't flag: the changelog mentions /v1/charges too, but history isn't drift."

## 1:00 Merge (20 s)

Click **Merge pull request**. While the Action runs (about 20 s):
> "When code ships, Doc Drift flags the pages it made wrong, and tells the Jira issue."

## 1:20 Confluence (50 s)

Reload the API guide. Point at the byline badge ("7 stale"). Click it.
> "Every stale sentence, with the fix ready."

Click **Apply fix** on the rate limit line, then on the endpoint line. Reload the page.
> "One click, and the page is right again. Page history keeps the old version."

## 2:10 Jira (15 s)

Switch to PLAT-33510. Open the Doc Drift panel.
> "The issue shows which docs this work touched, and how many fixes are left."

## 2:25 Rovo and MCP (30 s)

Open Rovo chat, pick the Doc Drift agent, ask "Which docs are out of date?". Then ask it to fix the runbook.
> "The Rovo agent can do the same in conversation, and the same tools are available over MCP, so a coding agent can check your diff before you commit."

## 2:55 Close (5 s)

> "Doc Drift. Docs that stay true, one pull request at a time."
