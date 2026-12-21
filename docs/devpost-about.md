## Inspiration

I'm an AI engineer on a team of about eight people. We ship fast: most days someone merges a big pull request, and more and more of that code is written with AI coding tools. The code keeps up with that pace. Our docs don't.

Docs go stale one pull request at a time. Someone renames an endpoint or lowers a rate limit, the review passes, and the Confluence page keeps saying the old thing. Nobody notices until a new teammate follows it, or a customer does. Going back through the docs after every big PR isn't realistic at our speed, so in practice it doesn't happen.

The information needed to catch this already exists at review time: the diff says exactly what changed. Nothing connected it to the docs. I built Doc Drift for my own team, and for any team that ships at this pace.

## What it does

- **Checks every pull request.** A GitHub Action sends the diff to Doc Drift. The PR gets one comment listing each Confluence sentence the change contradicts, what it should say instead, and why. Teams can make the check required, so code can't merge while it leaves docs wrong.
- **Flags pages when code ships.** When the change merges, each affected page gets a "7 stale" badge in its byline, a comment, and a `doc-drift-stale` label. The Jira issue named in the PR gets a comment and a Doc Drift panel listing the pages.
- **Fixes in one click.** The byline popup shows each stale sentence with its replacement. Apply fix edits the page. Dismiss marks a false alarm.
- **Rovo agent.** Ask "which docs are out of date?" or "fix the stale statements on this page". The agent lists findings, shows each change, and applies the ones you approve.
- **MCP for coding agents.** The same tools are exposed through the Rovo MCP server, with an open-source SKILL.md, so a coding agent like Claude Code can check a diff against the docs before you even open a pull request.
- **Self-healing.** If someone fixes a sentence by hand, Doc Drift notices it is gone and closes the finding.

## How I built it

- **Forge end to end.** A web trigger receives the diff, a queue consumer (up to 15 minutes) does the work, and UI Kit renders the Confluence byline, the Doc Drift home page, settings and the Jira issue panel.
- **Finding the right pages.** Doc Drift parses the diff and ranks the terms that disappeared: renamed routes, env vars, CLI flags, config keys and function names. Those are what make docs wrong. A CQL search finds the pages that mention them.
- **Forge LLM API (Claude)** reads each page next to the diff and returns findings as JSON: the exact sentence, the replacement, the reason and a confidence.
- **No made-up findings.** Every finding must quote the page word for word. Anything the model can't anchor to real text on the page is dropped before anyone sees it.
- **State lives on the page.** Findings are stored as a Confluence content property plus a label, so the byline, the Jira panel, the Rovo agent and the MCP tools all read the same data.
- **Permissions respected.** Rovo actions and MCP tools run as the app, so each one checks that the caller can read (or edit) the page first.
- **The GitHub Action** has no dependencies. It pulls the diff from the GitHub API, posts it, waits for the result and keeps one comment up to date.

## Challenges I ran into

- **Being precise without missing things.** Early versions flagged history ("June 2024: launched /v1/charges") as stale. The prompt and the sample data now cover this: history isn't drift, and the demo changelog page proves it.
- **Applying fixes safely.** Confluence storage format can split a sentence across markup. Doc Drift only replaces text it can find exactly once, and otherwise tells you what to change instead of guessing.
- **Long AI work inside Forge limits.** The web trigger answers in milliseconds and queues the job, and the Action polls for the result.

## Accomplishments that I'm proud of

- On the sample change (an endpoint rename, a switch to integer cents, a renamed env var, a lower rate limit and a renamed CLI flag), Doc Drift found all 11 stale statements across two pages in about 14 seconds, including the ones inside code samples, and left the changelog alone.
- One-click fixes that edit the real page and keep the old text in page history.
- 48 automated tests that run without an Atlassian account.

## What I learned

The hard part of AI review isn't finding problems, it's earning trust. Anchoring every finding to an exact quote, and showing the old and new text side by side, turned the output into something a reviewer can accept in seconds.

On the Forge side, I learned to split slow AI work from fast requests with a queue, and to keep shared state on the Confluence page itself so every surface (byline, Jira, Rovo, MCP) agrees.

## What's next

- Bitbucket Pipelines support alongside GitHub.
- Teamwork Graph: link findings to the pull requests already connected to each Jira issue.
- A weekly "doc health" digest per space.
- A Marketplace listing, so teams like mine can install it in a minute.
