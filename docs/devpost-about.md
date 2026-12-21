## Inspiration

I work as an AI engineer on a team of about 8 people. We move really fast, and there's a big PR going in almost every day. Keeping our Confluence docs up to date with all of that is honestly really hard. Someone changes an endpoint or renames an env var, the PR gets reviewed and merged, and nobody goes back to fix the docs. Then a few weeks later someone new follows the docs and they're just wrong.

Nobody on the team has time to go through every page after every PR, especially now that a lot of our code is written with AI tools and things change even faster. But the PR already shows exactly what changed, so I figured something should be able to check that against the docs automatically.

So I built Doc Drift for us. My team actually needs it, and I'm pretty sure any team working at this speed has the same problem.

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

The biggest thing I learned is that people won't trust an AI reviewer unless they can check its work quickly. That's why every finding quotes the exact sentence from the page and shows the fix right next to it, so you can tell in a few seconds if it's right.

I also learned a lot about Forge, like running the slow AI part in a queue so requests don't time out, and storing the findings on the Confluence page itself so Confluence, Jira, Rovo and MCP all show the same thing.

## What's next

- Bitbucket Pipelines support alongside GitHub.
- Teamwork Graph: link findings to the pull requests already connected to each Jira issue.
- A weekly "doc health" digest per space.
- A Marketplace listing, so teams like mine can install it in a minute.
