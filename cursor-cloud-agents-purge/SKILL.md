---
name: "cursor-cloud-agents-purge"
description: "Permanently delete cloud agent conversations in Cursor (cursor.com/agents) via the Cloud Agents API. Use when the user wants to purge, clear, wipe, or bulk-delete Cursor cloud agents chats, runs, or history — all agents, archived only, or a selected subset. Not for archiving only or clearing local Cursor IDE chat history."
---

# Cursor Cloud Agents Purge

Permanently delete cloud agent conversations in the user's Cursor account. The web UI at cursor.com/agents only offers Archive/Unarchive. Cookie sessions do not authenticate api.cursor.com. Permanent deletion requires a Cursor-type API key and `DELETE /v1/agents/{id}`.

## Hard rules

- Deletion is irreversible. Always back up in-scope agents before deleting.
- Confirm with the user **exactly once** after listing. That turn covers scope (if not already specified) and approval to back up and permanently delete. After approval, finish without further questions.
- `RUNNING` agents are skipped unless the user already asked to cancel them. Do not add a second question for them. Record skips in the report.
- Never print, log, or screenshot the API key secret. Hold it only in memory (an in-memory variable or a non-echoed environment variable).
- Mint a fresh temporary key for each run. Revoke it before exiting on completion, cancellation, or error, then verify the revoked key returns HTTP 401.

## Workflow

1. **Check login.** Open `https://cursor.com/agents` with the environment's browser tool. The sidebar must show a signed-in account. If it shows a login page, stop and ask the user to sign in.
2. **Create a temp API key.** From the signed-in Cursor session, open the dashboard API keys page. Confirm the page on this visit. Host and branding change; do not rely on a previously recorded domain. Create a key with type **Cursor** (not a model-provider API key) and a recognizable temp name such as `cursor-purge-temp`. The secret is shown once, inside the save dialog (often a `code` element). Read it into memory without printing it, then dismiss the dialog.
3. **Auth.** Send HTTP Basic auth `Authorization: Basic <base64(cursorKey + ':')>` (browser `btoa(cursorKey + ':')`, or a non-echoed header in the runtime). Cookies against `api.cursor.com` return `401 Invalid User API Key`.
4. **List agents.** `GET https://api.cursor.com/v1/agents` with no query params. `include_archived` returns `400`; archived agents are already included with status `"ARCHIVED"`. Repeat with `?cursor=<nextCursor>` while `nextCursor` is present. Sidebar project entries are agents and appear in this list.
5. **Confirm once.** Show one table: name, status, in scope (yes/no), planned backup filename. Give the total count. If scope is missing, ask for `ALL`, `ARCHIVED` only, or a named subset, and ask to proceed or cancel, in the same turn. If scope is already set, show the matching rows and ask to proceed or cancel. Call out `RUNNING` rows as skipped unless cancellation was already requested (`POST /v1/agents/{id}/runs/{runId}/cancel` before delete). On cancel, go to step 9. After approval, run steps 6–10 with no further questions.
6. **Back up** confirmed in-scope agents to `<artifactDir>/cursor-agent-backup-<YYYY-MM-DD>/`. If there is no artifact directory, use `./cursor-agent-backup-<YYYY-MM-DD>/` in the workspace and report the absolute path. For each agent:
   - `{id8}-{name-sanitized}-page.txt` — rendered text from `https://cursor.com/agents/{id}`, via `(document.querySelector('main') || document.body).innerText`.
   - `{id8}-runs.json` — `GET /v1/agents/{id}/runs?limit=20`.
   - `{id8}-{runId}.json` — `GET /v1/agents/{id}/runs/{runId}` for each run.
   - There is no `/conversation` endpoint (`404`). Say in the report that page text plus run metadata is the export.
   - `id8` is the 8 characters after a leading `bc-`, or the first 8 sanitized alphanumeric characters otherwise.
7. **Delete.** Cancel runs only for `RUNNING` agents the user already asked to cancel. Then `DELETE /v1/agents/{id}` for each remaining in-scope id. Success is HTTP 200. Keep per-agent failures and still revoke the key.
8. **Verify.** List again and confirm the expected remainder (`0` for a full purge). Reload `https://cursor.com/agents` and screenshot the sidebar.
9. **Revoke the temp key** on completion, cancellation, or any error before exit. On the API keys page, select the temp key row, open its actions control (it may appear only after the row is focused), delete the key, and confirm. The row must be gone, and a call with the revoked key must return `401`. If revocation fails, say so in the report and stop without claiming the key is gone.
10. **Report.** Separate deleted, skipped, and failed agents. Include the backup folder absolute path, whether the key revocation check returned 401, and a note that merged GitHub pull requests live in the repos and are unaffected.

## Troubleshooting

- 401 with cookies: expected; use the temp key.
- 400 when listing: remove query params. The default list includes archived agents.
- Dashboard key rows cannot be reused. Secrets appear only at creation. Always mint a fresh temp key.
- The actions control on a key row may appear only after that row is focused. Match the control labels shown on this visit.
- Dashboard host and product branding change. The stable contract is `api.cursor.com` and `/v1/agents`. As of November 2026 the keys page was observed at `grok.com/dashboard/api-keys` with "Grok Dashboard" branding; confirm the live page from the signed-in Cursor session.
