---
name: doc-drift
description: Check whether a code change makes any Confluence documentation wrong, before committing or opening a pull request, using the Doc Drift MCP server. Use when the user asks to check the docs, before committing a change that renames or removes an endpoint, environment variable, CLI flag, config key or default value, or when the user asks which docs are stale.
---

# Doc Drift for coding agents

Doc Drift reads a code diff, finds the Confluence pages that mention what changed, and reports each sentence the change makes wrong, with a suggested replacement.

## Setup (once)

```
claude mcp add --transport http doc-drift https://mcp.atlassian.com/forge/<doc-drift-app-id>
```

Then run `/mcp` and sign in with your Atlassian account. A site admin must turn the tools on under Admin, Apps, Connected apps, Tools.

## Before a commit or pull request

1. Get the diff. Use `git diff --staged`, or `git diff main...HEAD` for a whole branch. Stop if it is empty.
2. Call `check-diff` with the diff and a one-line title (the commit message is fine).
3. Wait about 20 seconds, then call `get-drift-check` with the returned `jobId`. If it is not done, wait 15 seconds and try again, up to 6 times.
4. If `staleStatements` is 0, say the docs look current and carry on.
5. Otherwise, for each page, list its link and each pair:
   - **Now says:** the current sentence
   - **Should say:** the suggested replacement
6. Offer to mention the stale pages in the pull request description. When the change merges, Doc Drift flags the pages in Confluence and the fixes can be applied there.

## Cleaning up docs

- `list-stale-docs` lists pages already flagged, optionally for one space.
- `get-page-drift` shows one page's open findings with their IDs.
- `apply-drift-fix` edits the page to apply one suggestion. Show the change and get a yes first.
- `dismiss-drift` marks a finding as a false alarm.

Never apply a fix without the user's go-ahead in this conversation.
