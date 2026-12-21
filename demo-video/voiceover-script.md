# Doc Drift demo: voice-over script

Total length 2:53.4. Times match both video files. Read each line when its time comes up.

## Title card

- **0:00.4** This is Doc Drift. It keeps your Confluence docs true to your code.

## Confluence: the API guide before the change

- **0:05.7** Here's our Payments API guide. Today, it's correct.
- **0:10.6** It names the API key variable, the charges endpoint, and a limit of a hundred requests a minute.
- **0:17.6** Watch what happens to it when one pull request merges.

## GitHub: the PR, the Doc Drift comment, the merge

- **0:23.0** This pull request moves payments to version two. The endpoint changes, amounts become cents, the key gets a new name, and the rate limit drops to sixty.
- **0:34.4** Code review would pass it. But Doc Drift already checked it against Confluence.
- **0:39.4** Eleven sentences in two pages will be wrong once this merges. For each one, you see what the page says now, what it should say, and why.
- **0:49.4** It also left the changelog alone. Old history isn't drift.
- **0:55.9** So let's merge it.
- **1:05.9** Merged. Now Doc Drift takes it from here.

## Confluence: the stale badge and Apply fix

- **1:12.0** The merge runs the GitHub Action, and Doc Drift flags the pages it made wrong. The badge shows up right on the page.
- **1:20.0** Every stale sentence, with the fix ready.
- **1:23.0** One click on Apply fix, and the page is updated. Page history keeps the old version.
- **1:31.5** Same for the endpoint.

## Confluence: the page after two fixes

- **1:41.2** Reload, and the page is right again. Five fixes to go.

## Jira: the Doc Drift panel and comment

- **1:50.8** Over in Jira, the issue behind the change shows which docs it touched and how many fixes are left. Doc Drift comments on the issue too.

## Confluence: the Doc Drift page

- **2:02.8** And the Doc Drift page lists every stale doc on the site.

## Rovo: picking the Doc Drift agent

- **2:10.5** There's a Rovo agent as well. Pick Doc Drift, and just ask.
- **2:23.5** Which docs are out of date?

## Rovo: the answer

- **2:32.7** It works from the same findings, and it can apply or dismiss fixes right in the chat. The same tools are on MCP, so a coding agent can check a diff before you even open a pull request.

## Closing card

- **2:48.6** Doc Drift. Docs that stay true, one pull request at a time.
