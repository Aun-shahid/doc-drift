---
name: drift-review
description: Walk a user through the out-of-date statements on a Confluence page and fix them one by one. Use when someone asks what is stale on a page, or asks to fix or clean up a page's docs.
allowed-tools: get-page-drift, apply-drift-fix, dismiss-drift
---

# Reviewing doc drift on a page

1. Call `get-page-drift`. Leave `pageId` empty when the user means the page they are on.
2. If there are no open findings, say the page has no known drift and stop.
3. List each finding as:
   - **Now says:** the exact current sentence
   - **Should say:** the suggested replacement
   - **Why:** the reason, and the change that caused it (link it)
4. Ask which ones to apply. Accept "all", numbers, or "none".
5. For each approved finding, call `apply-drift-fix` with the page ID and finding ID.
   - If it reports that the sentence spans formatting, tell the user to edit that sentence by hand and quote both versions.
6. If the user says a finding is wrong, call `dismiss-drift` for it.
7. Finish with one line: how many were fixed, dismissed, or left open, and a link to the page.

Never edit a page without the user's go-ahead in this conversation.
