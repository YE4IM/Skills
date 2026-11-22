---
name: "cursor-cloud-agents-purge"
description: "Permanently delete cloud agent conversations in Cursor (cursor.com/agents) via the Cloud Agents API. Use when the user wants to purge, clear, wipe, or bulk-delete Cursor cloud agents chats, runs, or history — all agents, archived only, or a selected subset."
---

# Cursor Cloud Agents Purge

Permanently delete cloud agent conversations in the user's Cursor account. The web UI at cursor.com/agents only offers Archive/Unarchive — there is no delete button anywhere — and cookie sessions do not authenticate api.cursor.com. Permanent deletion therefore requires a Cursor-type API key plus DELETE /v1/agents/{id}.

## Hard rules

- Deletion is irreversible. Always back up before deleting. Confirm with the user exactly once, showing the full list of agents found; after that, run to completion without further questions.
- Never print, log, or screenshot the API key secret. Keep it only in a REPL variable.
- Mint a fresh temporary key for each run and revoke it before finishing.

## Workflow

1. **Check login**: open https://cursor.com/agents and snapshot. The sidebar must show a signed-in account; if it shows a login page, stop and ask the user to sign in first.
2. **Create a temp API key**:
   - Open the dashboard's API keys page. cursor.com/dashboard redirects there; as of Nov 2026 it is hosted at grok.com/dashboard/api-keys with "Grok Dashboard" branding.
   - Click "Create API key". In the dialog set Type to "Cursor" (NOT "Grok API"), set a recognizable temp name such as aside-purge-temp, then click "Create key".
   - The "Save your API key" dialog shows the secret exactly once, inside a CODE element. Read it silently into a variable, e.g. page.evaluate(() => document.querySelector('[role="dialog"] code').textContent.trim()) stored as globalThis.cursorKey, then click "Done".
3. **Auth**: send header Authorization = 'Basic ' + Buffer.from(cursorKey + ':').toString('base64'). Cookies do NOT work against api.cursor.com (they yield 401 Invalid User API Key); the key is mandatory.
4. **List agents**: GET https://api.cursor.com/v1/agents with no query params (include_archived returns 400; archived agents are included by default with status "ARCHIVED"). Paginate by repeating with ?cursor=<nextCursor> while the response has nextCursor. Sidebar "Projects" entries are agents too and appear in this list.
5. **Pick scope** (first confirmation): ask the user whether to delete ALL agents, ARCHIVED only, or a named subset.
6. **Back up** the in-scope agents to <artifactDir>/cursor-agent-backup-<YYYY-MM-DD>/:
   - Rendered text: goto https://cursor.com/agents/{id}, then page.evaluate(() => (document.querySelector('main') || document.body).innerText); save as {id8}-{name-sanitized}-page.txt.
   - GET /v1/agents/{id}/runs?limit=20 → {id8}-runs.json.
   - Each run detail GET /v1/agents/{id}/runs/{runId} → {id8}-{runId}.json.
   - There is NO /conversation endpoint (404). Rendered page text plus run metadata is the best available export — say so in the report. id8 = the 8 chars after the bc- prefix.
7. **Confirm once**: present the in-scope list (name, status, age) and total count; offer proceed or cancel. Flag any agent with status "RUNNING" and offer to cancel its run first (POST /v1/agents/{id}/runs/{runId}/cancel) or skip it. After confirmation, run to completion without further questions.
8. **Delete**: for each in-scope agent id, DELETE /v1/agents/{id}; success is HTTP 200. Collect per-agent results.
9. **Verify**: re-run the listing and confirm the expected remainder (0 for full purge). Reload https://cursor.com/agents and screenshot the sidebar as proof.
10. **Revoke the temp key**: back on the api-keys page, click the temp key row, then the "Actions for <name>" button, then "Delete key", and confirm. Verify the row is gone and a call with the old key returns 401.
11. **Report**: table of deleted agents, backup folder path, and a note that merged GitHub PRs are unaffected (they live in the repos, not in Cursor's cloud).

## Troubleshooting

- 401 with cookies: expected; use the temp key.
- 400 when listing: remove query params; the default listing already includes archived agents.
- Existing keys shown in the dashboard cannot be reused: their secrets are displayed only at creation time. Always mint a fresh temp key.
- The Actions button on a key row appears only after the row is clicked/focused.
- Dashboard branding may change (host, plan names); the stable contract is the API host api.cursor.com and the /v1/agents endpoints.
