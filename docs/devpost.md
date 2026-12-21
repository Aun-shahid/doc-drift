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

1. Install Doc Drift with the installation link, into **both Confluence and Jira** on your site.
2. In Confluence, open **Apps, Doc Drift**, then the **Try it** tab.
3. Choose a space and click **Create sample pages**. This adds an API guide, a runbook and a changelog for a fictional payments service.
4. Leave **Treat as merged** on and click **Run the sample change**. In about 15 seconds you see the stale statements found, with suggested fixes.
5. Open the **Payments API guide** page. The byline shows the stale count. Click it, then **Apply fix** on any statement and reload the page.
6. Open Rovo chat, pick the **Doc Drift** agent and ask "Which docs are out of date?" or, on a page, "Fix the stale statements on this page".
7. To try the GitHub flow: open **Settings, Doc Drift** in Confluence (admin), copy the URL and secret into a repository's secrets as `DOC_DRIFT_URL` and `DOC_DRIFT_SECRET`, and add the workflow shown there. Open a PR that renames something your docs mention.
