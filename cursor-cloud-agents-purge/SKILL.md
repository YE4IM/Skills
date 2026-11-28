---
name: "cursor-cloud-agents-purge"
description: "Permanently delete cloud agent conversations in Cursor (cursor.com/agents) via the Cloud Agents API. Use when the user wants to purge, clear, wipe, or bulk-delete Cursor cloud agents chats, runs, or history — all agents, archived only, or a selected subset. Not for archiving only or clearing local Cursor IDE chat history."
---

# Cursor Cloud Agents Purge

Permanently delete cloud agent conversations in the user's Cursor account. The web UI at cursor.com/agents only offers Archive/Unarchive — there is no delete button anywhere — and cookie sessions do not authenticate api.cursor.com. Permanent deletion therefore requires a Cursor-type API key plus DELETE /v1/agents/{id}.

## Hard rules

- Deletion is irreversible. Always back up in-scope agents before deleting.
- Confirm with the user **exactly once** after listing the agents (covering scope if not already specified, any `RUNNING` agents, and final approval to back up and permanently delete); once confirmed, run to completion without further questions.
- Never print, log, or screenshot the API key secret. Hold it only in memory (e.g., an in-memory script variable or non-echoed environment variable).
- Mint a fresh temporary key for each run and **always revoke it before exiting — even if the user cancels or an error occurs** — then verify the revoked key returns HTTP 401.

## Workflow

1. **Check login**: open `https://cursor.com/agents` using the environment's browser automation tool and verify the sidebar shows a signed-in account. If it shows a login page, stop and ask the user to sign in first.
2. **Create a temp API key**:
   - Open the dashboard's API keys page (`https://cursor.com/dashboard` redirects there; as of Nov 2026 it is hosted at `grok.com/dashboard/api-keys` with "Grok Dashboard" branding).
   - Click "Create API key". In the dialog set Type to "Cursor" (NOT "Grok API"), set a recognizable temp name such as `cursor-purge-temp`, then click "Create key".
   - The "Save your API key" dialog shows the secret exactly once inside a `code` element (e.g., `[role="dialog"] code`). Read it silently into an in-memory variable without printing or logging it, then click "Done".
3. **Auth**: send HTTP Basic auth `Authorization: Basic <base64(cursorKey + ':')>` (for example `btoa(cursorKey + ':')` in browser JS, or `base64` / non-echoed auth header in your runtime). Cookies do NOT work against `api.cursor.com` (they yield `401 Invalid User API Key`); the temp key is mandatory.
4. **List agents**: `GET https://api.cursor.com/v1/agents` with no query params (`include_archived` returns `400`; archived agents are included by default with status `"ARCHIVED"`). Paginate by repeating with `?cursor=<nextCursor>` while the response has `nextCursor`. Sidebar "Projects" entries are agents too and appear in this list.
5. **Confirm once (scope + delete approval)**:
   - Present the agents found (name, status, age) and total count.
   - If the user has not yet specified scope, ask them to choose `ALL`, `ARCHIVED` only, or a named subset **and** confirm proceeding to back up and permanently delete in this same turn; if scope was already specified, present the matching in-scope list and ask to proceed or cancel.
   - Flag any in-scope agent with status `"RUNNING"` and ask whether to cancel its run first (`POST /v1/agents/{id}/runs/{runId}/cancel`) or skip it.
   - If the user cancels, jump directly to Step 9 to revoke the temp key. Once confirmed, run Steps 6–10 to completion without further questions.
6. **Back up** all confirmed in-scope agents to `<artifactDir>/cursor-agent-backup-<YYYY-MM-DD>/` (if the current environment has no artifact directory, save to `./cursor-agent-backup-<YYYY-MM-DD>/` in the workspace and report the absolute path):
   - Rendered text: navigate to `https://cursor.com/agents/{id}` with the browser tool and extract `(document.querySelector('main') || document.body).innerText`; save as `{id8}-{name-sanitized}-page.txt`.
   - `GET /v1/agents/{id}/runs?limit=20` → `{id8}-runs.json`.
   - Each run detail `GET /v1/agents/{id}/runs/{runId}` → `{id8}-{runId}.json`.
   - There is NO `/conversation` endpoint (`404`). Rendered page text plus run metadata is the best available export — say so in the report.
   - `id8` = the 8 characters after a leading `bc-` prefix (or the first 8 sanitized alphanumeric characters of the ID if it does not start with `bc-`).
7. **Delete**: if the user chose to cancel any `RUNNING` agents, cancel their active runs first. Then for each in-scope agent ID, `DELETE /v1/agents/{id}`; success is HTTP `200`. Collect per-agent results (including any failures) without aborting key revocation.
8. **Verify**: re-run the listing and confirm the expected remainder (`0` for a full purge). Reload `https://cursor.com/agents` and screenshot the sidebar as proof.
9. **Revoke the temp key (mandatory finally step — run on completion, cancellation, or error)**: back on the API keys page, click the temp key row, then the `"Actions for <name>"` button, then `"Delete key"`, and confirm. Verify the row is gone and an API call with the revoked key returns `401`.
10. **Report**: table of deleted (and any skipped/failed) agents, backup folder absolute path, key revocation confirmation, and a note that merged GitHub PRs are unaffected (they live in the repos, not in Cursor's cloud).

## Troubleshooting

- 401 with cookies: expected; use the temp key.
- 400 when listing: remove query params; the default listing already includes archived agents.
- Existing keys shown in the dashboard cannot be reused: their secrets are displayed only at creation time. Always mint a fresh temp key.
- The Actions button on a key row appears only after the row is clicked/focused.
- Dashboard branding may change (host, plan names); the stable contract is the API host `api.cursor.com` and the `/v1/agents` endpoints.
