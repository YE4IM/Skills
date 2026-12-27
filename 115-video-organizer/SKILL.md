---
name: 115-video-organizer
description: >-
  Flatten video folders and normalize video filenames inside a 115 Pan (115.com)
  directory in rate-limited batches, oldest to newest, via ego-browser and 115
  web APIs. Use when the user asks to organize, flatten, extract, deduplicate,
  or batch-rename video folders or files on 115 Pan. Not for local filesystem
  renaming, permanently emptying the 115 recycle bin, offline downloading, or
  organizing non-video documents.
---

# 115 Video Organizer

Safely flattens video folders and normalizes filenames inside a target 115 Pan
subfolder (`cid`) using the user's logged-in `ego-browser` session and 115 web
APIs:

1. Paginates the target directory (`> 1150` items supported) and sorts items
   **oldest to newest** client-side by modification time (`te || tu`).
2. Recursively locates qualifying videos inside folders, filtering out promo/ad
   clips (default: `< 50 MB` or `< 60 s`).
3. Normalizes filenames to `CODE[-UC|-C|-U|-C-U][-LTX][-1|-2|...].<ext>` and
   resolves collisions against existing root filenames and sibling items inside
   the folder.
4. **Renames inside the folder first**, moves to the target root, **verifies
   every moved `fid` exists in the root with its exact expected filename**, and
   only then moves the original folder to the 115 recycle bin.
5. Runs in rate-limited batches (default: `10` items/batch, `1 s` between
   mutating calls, `10 s` between batches) with per-item atomic state
   checkpoints and `--resume`.

## Prerequisites

- Load the `ego-browser` skill first (`ego-browser skill`) if not already read
  in the current conversation.
- Ensure `node` (v18.7+ / v20+ recommended) is available for the CLI
  orchestrator and `node:test` unit tests.
- The user must be logged into `115.com` in `ego-browser`. If a batch emits
  `__BATCH_NEEDS_LOGIN__` (exit code `2`), the script automatically calls
  `task.handOff()`; ask the user to complete login or verification in the
  browser, then resume with `--resume`.

## Confirm Rules Before Mutating

Confirm these rules with the user (or follow their explicit instructions) before
running any live batch:

- Target 115 subfolder URL or numeric `cid` (drive root `cid=0` is blocked).
- Scope: folders **and** loose root videos (default), or `--folders-only`.
- Allowed suffix exceptions: `-C`, `-U` (maps `_uncensored` -> `-U`, preserves
  `-UC`), `-LTX`.
- Ad-clip filter thresholds (default: `--ad-size-mb 50 --ad-duration-sec 60`).
- Recycle-bin behavior: only qualifying video files are moved out of flattened
  folders; remaining folder contents (filtered ad clips, images, `.nfo`,
  subtitles, text files) move to the 115 recycle bin with the folder and are
  never permanently deleted.
- Whether to start with a `--dry-run` preview and/or a small trial batch (e.g.,
  3 items) before running batches of 10.

## Workflow

Replace `<skill-dir>` with the path to this skill directory.

1. **Run offline unit tests** (after any script change):

   ```bash
   node --test "<skill-dir>/tests"
   ```

2. **Preview with `--dry-run`** (read-only, no POST requests; writes to a
   separate default state file `115_organize_dryrun_<cid>.json`):

   ```bash
   node "<skill-dir>/scripts/run_all.mjs" \
     --cid "<115_URL_OR_CID>" \
     --batch-size 10 \
     --max-batches 1 \
     --dry-run
   ```

3. **Run a small trial batch** (e.g., first 3 eligible items) and present a
   before/after table for user confirmation:

   ```bash
   node "<skill-dir>/scripts/run_all.mjs" \
     --cid "<115_URL_OR_CID>" \
     --batch-size 3 \
     --max-batches 1
   ```

4. **Run batch-by-batch or full directory**:

   - Next single batch of 10 (resume skips already-recorded skip IDs):
     ```bash
     node "<skill-dir>/scripts/run_all.mjs" \
       --cid "<115_URL_OR_CID>" \
       --batch-size 10 \
       --pause 10 \
       --max-batches 1 \
       --resume
     ```
   - Entire directory until finished (`--max-batches 0`, safety cap 100 batches
     per invocation; rerun with `--resume` if more remain):
     ```bash
     node "<skill-dir>/scripts/run_all.mjs" \
       --cid "<115_URL_OR_CID>" \
       --batch-size 10 \
       --pause 10 \
       --max-batches 0 \
       --resume
     ```

   Run long jobs asynchronously without polling; wait for completion and report
   once finished or interrupted.

   Run `node "<skill-dir>/scripts/run_all.mjs" --help` for all flags
   (`--folders-only`, `--ad-size-mb`, `--ad-duration-sec`, `--op-delay`,
   `--space`, `--state`, `--no-reload`, `--close-tab`).

5. **Report summary** (printed directly in the CLI's final JSON summary):

   - Before/after total, folder, and file counts (verify against the reloaded
     115 web UI count).
   - Total `foldersFlattened`, `videosMoved`, `looseFilesRenamed`,
     `adsDiscarded`, and `duplicateRenames`.
   - Every skipped item from the state file (special codes, date-format codes,
     empty/ad-only folders, folders with unparseable videos) and why it was kept
     untouched.
   - Absolute path to the JSON state file for audit or resuming.

## Hard Safety Rules

- **Block drive root `cid=0`**: never flatten the entire 115 Pan root directory.
- **Never delete before verifying**: `/rb/delete` runs only after a fresh root
  listing confirms every moved `fid` exists in the target root with its exact
  expected filename.
- **Rename before move**: avoids name conflicts against existing root files and
  other siblings inside the source folder (including ignored ad clips and
  non-video files).
- **Skip instead of guessing**: folders with zero qualifying videos or any
  unparseable qualifying video (including large `> 50 MB` ad videos without a
  recognizable code) are skipped intact for user review.
- **Isolate dry-run and live state**: `--dry-run` defaults to
  `115_organize_dryrun_<cid>.json`, runs a single preview batch, and cannot be
  combined with `--resume` (which also refuses CID or mode mismatches).
- **Hard stop on unexpected errors**: stop immediately on auth (JSON auth
  errors, HTTP 401/403, captcha, or HTML login redirects) or unexpected
  `state: false` responses without deleting unverified folders or finishing the
  browser task space.
- See [references/115-api-and-rules.md](./references/115-api-and-rules.md) for
  API contracts, naming rules, edge cases, and `ego-browser` pitfalls.
