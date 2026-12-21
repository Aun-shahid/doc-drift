# Doc Drift: Devpost submission

Everything below follows the Devpost form, field by field.

**Category:** Apps for Software Teams
**Bonus prizes:** Best Agents (Rovo agent, actions and skill), Best app with MCP (rovo:mcp + open-source SKILL.md)

## Project name

Doc Drift

## Elevator pitch

AI writes code faster than anyone can keep the docs up to date. Doc Drift checks every pull request against your Confluence pages and lets you fix each outdated sentence in one click.

## About the project

Paste the contents of [devpost-about.md](devpost-about.md) as is. It is already in Devpost Markdown.

## Built with

atlassian-forge, forge-ui-kit, forge-llm, confluence, jira, rovo, mcp, claude, typescript, react, node.js, github-actions, github-api, confluence-rest-api, jira-rest-api, cql, vitest

## Try it out links

- https://github.com/Aun-shahid/doc-drift
- https://github.com/Aun-shahid/acme-payments-demo/pull/1 (a real PR checked by Doc Drift, then merged)
- https://github.com/Aun-shahid/doc-drift#install (the full installation link is too long for Devpost's 255-character limit, so it lives in the README)

## Image gallery

Upload in this order from `brand/gallery/`. All are 1500x1000 (3:2). Captions to paste:

1. `1-doc-drift.png`: Doc Drift checks every pull request against your Confluence docs and suggests the fix.
2. `2-pr-comment.png`: Before you merge, Doc Drift comments on the PR with each Confluence sentence the change will make wrong, and what it should say instead.
3. `3-confluence-fix.png`: After the merge, the page shows a stale badge. Click it to see each outdated sentence and fix it with one click.
4. `4-jira-panel.png`: The Jira issue behind the change shows which docs it touched and how many fixes are left.
5. `5-rovo-agent.png`: Ask the Doc Drift agent in Rovo which docs are out of date, and it lists every finding.

## Demo video

YouTube only, set to **Public** (unlisted and private are not accepted). Length 2:59.

## Testing instructions

You need a Confluence and Jira Cloud site where you are an admin. Rovo must be on for step 6.

1. Open the installation link and install Doc Drift on your site. Choose **both Confluence and Jira**.
2. In Confluence, open **Apps** in the top bar, then **Doc Drift**, then the **Try it** tab.
3. Pick a space and click **Create sample pages**. This adds an API guide, a runbook and a changelog for a made-up payments service.
4. Leave **Treat as merged** on and click **Run the sample change**. After about 15 seconds you'll see the stale statements it found, each with a suggested fix.
5. Open the **Payments API guide** page. The byline shows how many statements are stale. Click it, press **Apply fix** on one, and reload the page to see the edit.
6. Open Rovo chat, pick the **Doc Drift** agent and ask "Which docs are out of date?" On a page, you can also ask "Fix the stale statements on this page".
7. (Optional, GitHub and Jira) In Confluence, open **Settings**, then **Doc Drift** (admin). Copy the URL and secret into a GitHub repository's secrets as `DOC_DRIFT_URL` and `DOC_DRIFT_SECRET`, and add the workflow file shown on that page. Open a PR that renames something your docs mention, with a Jira issue key in the title (for example `ABC-123 Rename the charges endpoint`). Doc Drift comments on the PR. When you merge it, the pages get flagged and the Jira issue gets a comment and the Doc Drift panel.

To see the GitHub part without setting anything up, look at this real PR: https://github.com/Aun-shahid/acme-payments-demo/pull/1

## Codegeist questions

**Start date:** December 11, 2026

**New or existing:** New

**Installation link:** see the README (the full link is too long for some fields): https://github.com/Aun-shahid/doc-drift#install

**App ID:** ec82529b-777c-4cf2-bf4d-4c3b80e92106

**Main technology requirement:**

Doc Drift is built entirely on Forge: a web trigger, a queue consumer, Forge storage, the Forge LLM API and UI Kit. It uses:

- **Confluence:** finds affected pages with CQL, shows the stale badge and fix popup in the page byline, adds a comment and a label, stores findings as a content property, and edits the page when you click Apply fix. It also has a Doc Drift page and an admin settings page.
- **Jira:** a Doc Drift issue panel and a comment on the issue named in the PR, showing which pages the change made stale and how many fixes are left.
- **Rovo:** a Doc Drift agent with actions to list findings, apply fixes and dismiss them, a skill, and the same tools over Rovo MCP so coding agents can use them.
- **Forge LLM API:** Claude compares each page with the diff and returns findings, which must quote the page exactly.

A small GitHub Action sends each PR diff to the web trigger.

**Category:** Apps for Software Teams

**Why this category:** Doc Drift is built for software teams. It sits in the pull request workflow and keeps engineering docs in Confluence in sync with the code. That's a problem my own dev team runs into all the time, since we merge a big PR almost every day. It works with the tools software teams already use: GitHub, Confluence, Jira and Rovo.

**Experience with Forge:**

What worked well: I could build for Confluence, Jira and Rovo in one app with one deploy. UI Kit made the byline popup and the Jira panel quick to build. The queue let me run long AI checks without hitting time limits, and having the LLM API built in meant no API keys or outside servers. Storing findings as Confluence content properties meant every part of the app showed the same data without extra work.

What I struggled with: the Forge CLI on Windows. Running it from Git Bash broke my login once, and deploys often failed with ECONNRESET during upload, so I retried a lot. Web triggers have short time limits, so I had to make the GitHub flow async with a job queue and polling. Applying fixes was tricky too, because Confluence storage format can split one sentence across several tags. Testing the Rovo agent meant a full deploy for every change, which slowed me down.

What I'd improve: automatic retries in the CLI when uploads fail, better Windows support, a faster way to test Rovo agents and the LLM API locally, and clearer docs on whether storing account IDs in Forge storage counts as personal data.

**AI tools:** Claude Code for most of the coding, the tests, the docs and the scripts that recorded the demo video. Inside the app, Doc Drift uses Claude through the Forge LLM API to compare pages with the diff.
