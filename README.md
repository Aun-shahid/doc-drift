# Doc Drift

AI writes code faster than anyone can keep the docs up to date. Doc Drift checks every pull request against your Confluence docs, tells you which sentences the change will make wrong, and gives you the fixed sentence.

Built on Atlassian Forge for Codegeist 2026.

## Install

**[Install Doc Drift](https://developer.atlassian.com/console/install/ec82529b-777c-4cf2-bf4d-4c3b80e92106?signature=AYABeG3%2Ba7QmGGf%2FCU85EzztWc0AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBbLb5dlVjDY8onxd441Yj1QAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGZRigUoTBvDCUbptQIBEIA7oDvmEZyP15pYuNd1MiMB0X04C%2BaXN4wq%2BpkVlkiLTcX2OA5tUoQ2zjAzKq6r7JFqEDiyhWg%2FdeLleswAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGkfvuMFneQRM0sXymrFWHoAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM9LvZ8Hw4%2B6Gx0dyVAgEQgDuLQglQ6d%2F%2BCqDoJUVDFGlhwP9VNLj8XFxp%2BJGrgfWMyYIqFYXo6yZK1dPhjZiBT6nGvlujkN6JVW8GWgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAUHBlOtwXCmWtVi9OLwYBiMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAykMVXWKRFqmLhGEP8CARCAO%2Bu7pFpplw1Fp%2BVKCrdlx%2FzS77QxiqMVtDEoLzu%2BAQIubqr3TsVXVqnBkiDipkC6W4NOzI0ENZiiSUmrAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFq34rpeRaTJNDKeKtST2GL%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ%2BU%2B%2F3pwTZ3ZceN0pJfCT67uQAqG%2Bfdu13Np%2F4ID9yE7O7T0C7DO4lQyYQfut%2F8dHbxUunW0t9ev0NacxifAUnltA%3D&product=confluence&product=jira)** on your Atlassian site. Pick both Confluence and Jira when asked.

Then follow [Try the demo](#try-the-demo) to see it work in a couple of minutes. You don't need GitHub for that.

## What it does

- **On every pull request**, a GitHub Action sends the diff to Doc Drift. The PR gets one comment listing each doc sentence the change contradicts, with the suggested replacement. Optionally, the check fails until the docs are handled.
- **When the code merges**, the affected Confluence pages are flagged. They get a "N stale" badge in the byline, a comment, and the `doc-drift-stale` label. The Jira issue named in the PR title or branch gets a comment and a Doc Drift panel listing the pages.
- **Fixing is one click.** Open the byline badge and press **Apply fix**, or ask the **Doc Drift Rovo agent** ("fix the stale statements on this page").
- **From your editor.** The same tools are exposed over MCP, so Claude Code can check your diff before you commit. See [agent-skills/doc-drift/SKILL.md](agent-skills/doc-drift/SKILL.md).
- **Self-healing.** If someone fixes a sentence by hand, Doc Drift notices it is gone and closes the finding.

## How it works

```
GitHub Action --diff--> web trigger --job--> queue --> consumer
                                                         |
         1. pull terms from the diff: routes, env vars, flags, renamed identifiers
         2. CQL search for pages that mention them
         3. Forge LLM (Claude) compares each page with the diff
         4. keep only findings that quote the page word for word
         5. PR comment; if merged: page property + label + comment, Jira property + comment
```

- Findings live **on the page** as a content property, so the byline, Jira panel, Rovo agent and MCP tools all see the same state.
- Every finding must quote the page exactly. Anything the model cannot anchor to real text is dropped.
- Terms that disappeared in the diff (renamed or removed) rank first in the search, because those are what make docs wrong.
- Rovo actions and MCP tools run as the app, so each one checks the caller's Confluence permission on the page first.

## Set up

Requires Node.js 24.22.1 or newer and the Forge CLI (`npm install -g @forge/cli`).

```
npm install
forge login
forge register doc-drift
forge deploy
forge install --demo-site            # pick Confluence, then run again for Jira
```

1. In Confluence, open **Settings, Doc Drift**. Copy the web trigger URL and secret into your GitHub repository secrets as `DOC_DRIFT_URL` and `DOC_DRIFT_SECRET`.
2. Add the workflow shown on that page as `.github/workflows/doc-drift.yml`.
3. Optional: open **Apps, Doc Drift, Try it** to create sample pages and run a sample change without GitHub.

For MCP, a site admin turns the tools on under **Admin, Apps, Connected apps, Tools**, then:

```
claude mcp add --transport http doc-drift https://mcp.atlassian.com/forge/<app-id>
```

## Try the demo

A live PR checked by Doc Drift: https://github.com/Aun-shahid/acme-payments-demo/pull/1

[demo/acme-payments](demo/acme-payments) is that tiny payments service, and [demo/pr-42.patch](demo/pr-42.patch) is the change. It renames `/v1/charges` to `/v2/payments`, switches amounts to cents, renames `PAYMENTS_API_KEY`, lowers the rate limit from 100 to 60 a minute, and renames `--dry-run` to `--plan`.

The sample Confluence pages (created from **Try it**) include a changelog that mentions `/v1/charges` as history. Doc Drift leaves it alone: history is not drift.

## Develop

```
npm test            # unit and pipeline tests, no Atlassian account needed
npm run typecheck
forge tunnel        # live reload against your dev site
```

| Path | What |
| --- | --- |
| `src/core/` | Pure logic: diff parsing, term ranking, prompts, anchoring, page state, reports |
| `src/backend/` | Forge side: web trigger, queue consumer, Confluence, Jira, storage, LLM |
| `src/frontend/` | UI Kit: byline popup, Jira panel, Doc Drift home, settings |
| `src/index.ts` | Entry points named in `manifest.yml` |
| `github-action/` | The GitHub Action (no dependencies) |
| `skills/` | Rovo skill bundled with the app |
| `agent-skills/` | Skill file for Claude Code and other MCP clients |

## License

MIT
