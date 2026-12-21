# Doc Drift privacy policy

Last updated: December 22, 2026

Doc Drift is an Atlassian Forge app made by Aun Shahid. This page explains what it reads, what it keeps, and where that data lives.

## Where your data lives

Doc Drift runs entirely on Atlassian Forge. There are no servers of our own, and the app has no permission to call any service outside Atlassian. Everything it keeps is stored either in your site's Forge app storage or on your own Confluence pages.

## What Doc Drift reads

- Confluence pages and spaces, to find pages that mention something a code change removed or renamed.
- Jira issues named in a pull request title, branch or description, to add a comment and show the Doc Drift panel.
- The code diff that your GitHub Action sends to the app's web trigger.

## What Doc Drift keeps

- **Check records**, in Forge app storage: the diff, the pull request title, link, repository and commit, and the results of the check.
- **Your Atlassian account ID**, only when you start a check from the Doc Drift page, Rovo or MCP. It is used to make sure results only cover pages you are allowed to see or edit, and to show you your own checks. Doc Drift does not store names or email addresses.
- **Findings on each page**, as a Confluence content property and a `doc-drift-stale` label. When a finding is fixed or dismissed, the account ID of the person who did it is saved with it.
- **Settings**, and a secret that your GitHub Action uses to talk to Doc Drift.

## AI processing

To find outdated statements, Doc Drift sends the diff and the text of matching pages to the Forge LLM API, which Atlassian hosts on its own platform. Nothing is sent to any other AI service.

## What goes back to GitHub

Your GitHub Action reads the results from the web trigger and posts them as a comment on the pull request. That comment is controlled by your repository and your GitHub token.

## Sharing

We do not sell data, show ads, or use tracking or analytics. We do not share your data with anyone.

## Deleting data

Uninstalling the app removes its Forge storage, following Atlassian's Forge data retention rules. Findings saved on Confluence pages stay with those pages until you delete them or remove the property.

## Contact

Questions: https://github.com/Aun-shahid/doc-drift/issues
