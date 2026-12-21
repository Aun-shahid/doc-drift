# Doc Drift: Devpost submission

**Category:** Apps for Software Teams
**Bonus prizes:** Best Agents (Rovo agent, actions and skill), Best app with MCP (rovo:mcp + open-source SKILL.md)

## Tagline

AI writes code faster than anyone can keep the docs up to date. Doc Drift checks every pull request against your Confluence pages and lets you fix each outdated sentence in one click.

## Inspiration

On our team, docs go stale one pull request at a time. Someone renames an endpoint or lowers a rate limit, the code review passes, and the Confluence page keeps saying the old thing for months. Nobody notices until a new hire follows it, or a customer does. Now that AI coding agents write a lot of our code, we merge more pull requests than ever, and the docs fall behind even faster. The information to catch this exists at review time: the diff says exactly what changed. Nothing connects it to the docs.

## What it does

- **Checks every pull request.** A GitHub Action sends the diff to Doc Drift. The PR gets one comment listing each Confluence sentence the change contradicts, what it should say instead, and why. Teams can make the check required, so code can't merge while it leaves docs wrong.
- **Flags pages when code ships.** When the change merges, each affected page gets a "7 stale" badge in its byline, a comment, and a `doc-drift-stale` label. The Jira issue named in the PR gets a comment and a Doc Drift panel listing the pages.
- **Fixes in one click.** The byline popup shows each stale sentence with its replacement. Apply fix edits the page; Dismiss marks a false alarm.
- **Rovo agent.** Ask "which docs are out of date?" or "fix the stale statements on this page". The agent lists findings, shows each change, and applies the ones you approve.
- **MCP for coding agents.** The same tools are exposed through the Rovo MCP server, with an open-source SKILL.md, so Claude Code can check a diff against the docs before you even commit.
- **Self-healing.** If someone fixes a sentence by hand, Doc Drift notices it is gone and closes the finding.

## How we built it

- **Forge** end to end: a web trigger receives the diff, a queue consumer (up to 15 minutes) does the work, UI Kit renders the Confluence byline, the Doc Drift home page, settings and the Jira issue panel.
- **Finding the right pages.** We parse the diff and rank the terms that disappeared: renamed routes, env vars, CLI flags, config keys, function names. Those are what make docs wrong. A CQL search finds pages that mention them.
- **Forge LLM API (Claude)** reads each page next to the diff and returns findings as JSON: the exact sentence, the replacement, the reason and a confidence.
- **No made-up findings.** Every finding must quote the page word for word. Anything the model cannot anchor to real text on the page is dropped before anyone sees it.
- **State lives on the page.** Findings are stored as a Confluence content property plus a label, so the byline, the Jira panel, the Rovo agent and the MCP tools all read the same data.
- **Permissions respected.** Rovo actions and MCP tools run as the app, so every one checks that the caller can read (or edit) the page first.
- **The GitHub Action** has no dependencies: it pulls the diff from the GitHub API, posts it, waits for the result and keeps one comment up to date.

## Challenges we ran into

- Getting precise without missing things. Early versions flagged history ("June 2024: launched /v1/charges") as stale. The prompt and the sample data now cover this: history is not drift, and the demo changelog page proves it.
- Applying fixes safely. Confluence storage format can split a sentence across markup. Doc Drift only replaces text it can find exactly once, and falls back to telling you what to change when it can't.
- Long-running AI work inside Forge limits: the web trigger answers in milliseconds and queues the job, and the Action polls for the result.

## Accomplishments that we're proud of

- On the sample change (an endpoint rename, a switch to integer cents, a renamed env var, a lower rate limit and a renamed CLI flag), Doc Drift found all 11 stale statements across two pages in about 14 seconds, including the ones inside code samples, and left the changelog alone.
- One-click fixes that edit the real page and keep history in page versions.
- 48 automated tests that run without an Atlassian account.

## What we learned

The hard part of AI review is not finding problems, it is earning trust. Anchoring every finding to an exact quote, and showing old and new side by side, made the output something a reviewer can accept in seconds.

## What's next

- Bitbucket Pipelines support alongside GitHub.
- Teamwork Graph: link findings to the pull requests already connected to each Jira issue.
- A weekly "doc health" digest per space.
- Marketplace listing.

## Built with

atlassian-forge, confluence, jira, rovo, forge-llm, claude, mcp, typescript, react, ui-kit, github-actions

## Links

- Code: https://github.com/Aun-shahid/doc-drift
- Demo repository with a live PR checked by Doc Drift: https://github.com/Aun-shahid/acme-payments-demo/pull/1

## Testing instructions

1. Install Doc Drift with the installation link, into **both Confluence and Jira** on your site.
2. In Confluence, open **Apps, Doc Drift**, then the **Try it** tab.
3. Choose a space and click **Create sample pages**. This adds an API guide, a runbook and a changelog for a fictional payments service.
4. Leave **Treat as merged** on and click **Run the sample change**. In about 15 seconds you see the stale statements found, with suggested fixes.
5. Open the **Payments API guide** page. The byline shows the stale count. Click it, then **Apply fix** on any statement and reload the page.
6. Open Rovo chat, pick the **Doc Drift** agent and ask "Which docs are out of date?" or, on a page, "Fix the stale statements on this page".
7. To try the GitHub flow: open **Settings, Doc Drift** in Confluence (admin), copy the URL and secret into a repository's secrets as `DOC_DRIFT_URL` and `DOC_DRIFT_SECRET`, and add the workflow shown there. Open a PR that renames something your docs mention.
