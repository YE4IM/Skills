# 115 Pan Web API Reference & Operational Rules

## Verified 115 Web API Endpoints

All requests run inside the logged-in `115.com` page via `page.fetch()` with
`credentials: "include"`. POST endpoints require
`Content-Type: application/x-www-form-urlencoded`.

| Action | Method & URL | Parameters | Success Check |
| --- | --- | --- | --- |
| List directory | `GET https://webapi.115.com/files?aid=1&cid=<CID>&o=user_utime&asc=1&offset=<N>&show_dir=1&limit=1150&snap=0&format=json` | Paginate with `offset += data.length` until `all.length >= count` | `json.state === true` |
| Rename file(s) | `POST https://webapi.115.com/files/batch_rename` | `files_new_name[<fid>]=<newName>&format=json` | `json.state === true` |
| Move file(s) | `POST https://webapi.115.com/files/move` | `pid=<targetCid>&fid[0]=<fid>&format=json` | `json.state === true` |
| Delete folder to recycle bin | `POST https://webapi.115.com/rb/delete` | `fid[0]=<folderCid>&pid=<parentCid>&ignore_warn=1&format=json` | `json.state === true` |

### Key Listing Fields

- Directories have `!item.fid`; ID is `item.cid`.
- Files have `item.fid`; ID is `item.fid`.
- `n`: filename or folder name
- `s`: file size in bytes (0-byte files are filtered as ad/empty clips when `--ad-size-mb > 0`)
- `ico`: extension (lowercase, without dot)
- `play_long`: video duration in seconds (`0` if unavailable; unknown duration falls back to size check)
- `te` / `tu`: modification timestamps (Unix seconds, string)

---

## Naming Rules

Canonical format:

```text
<CODE>[-UC|-C|-U|-C-U][-LTX][-1|-2|...].<ext>
```

- **Code matching**:
  - `FC2-PPV-\d{5,8}` (handles missing/underscore/space separators; rejects 9+
    digit numbers rather than truncating).
  - Standard codes: optional `1-3` leading digits + `2-8` letters + optional
    separator + `3-5` digits (e.g., `PRTD-033`, `550ENE-007`, `390JAC-086`).
  - `T28`/`T38`-style codes (`[A-Za-z]\d{2}[-_ ]\d{3,5}` with mandatory
    separator) are both recognized as canonical and normalized when dirty
    (e.g., `4k2.com@t38-062.mp4` -> `T38-062.mp4`).
- **Stripped noise**:
  - Site prefixes and trailing tags around `@`: `@`-delimited segments are
    cleaned and inspected right-to-left, picking the rightmost segment matching
    a recognizable code, date-format code, or special-suffix code (handling
    prefixes like `4k2.com@`, `hhd800.com@`, `jav123@SSIS-001.mp4` as well as
    trailing tags like `SSIS-001@4k2.com.mp4`, `SSIS-001@1080p.mp4`,
    `4k2.com@SSIS-001@4k.mp4`, and `SSIS-001@www.4k2.com_ad.mp4`). Cleaned
    trailing segments to the right of the matched code segment are still
    inspected for exception flags (e.g., `SSIS-001@1080p-C.mp4` ->
    `SSIS-001-C.mp4`). Also strips leading `\`, `/`, and spaces.
  - Embedded domain names and explicit `www.`/`http(s)://` URLs without `@`
    (e.g., `[hhd800.com]PRTD-033.mp4`, `av666.tv_SSIS-001.mp4`,
    `www.av-123.com_SSIS-001.mp4`, `XUU630.COM`) so site domains are never
    misparsed as studio codes. Two-letter ccTLDs immediately after a hyphenated
    code (e.g., `SSIS-001.cn.mp4`, `SSIS-001.jp.mp4`) are preserved as codes.
  - Standalone video resolution/source/codec tags (e.g., `HD1080P`, `HDTV1080p`,
    `FHD1080`, `UHD2160`, `QHD1440`, `SD480`, `SDR1080`, `BD1080p`, `BDRIP1080`,
    `BRRIP1080p`, `BluRay_1080p`, `WEB1080`, `WEB-DL1080p`, `WEB.DL_1080`,
    `WEBRIP1080`, `HDR1080`, `RAW1080`, `DVD480`, `HEVC1080p`, `AVC1080p`,
    `10BIT_1080p`, `60FPS_1080`) so tags preceding a code are not misparsed as
    studio codes.
  - `_restored`, `_wm`, `ja`, Chinese/Japanese titles, brackets, etc.
- **Preserved exception flags** (strict canonical order, uppercase):
  - `-C` (standalone `c` token, including CJK-adjacent forms like `-C中文` or `【C】`)
  - `-U` (standalone `u` or `uncensored` token)
  - `-UC` (standalone `uc` token; supersedes separate `-C`/`-U`)
  - `-LTX` (standalone `ltx` token, `(LTX)`, `_LTX_`, or `ltx` directly after
    digits such as `MISM-220ltx`)
  - Out-of-order or duplicated flags (e.g., `SSIS-001-LTX-C.mp4`,
    `SSIS-001-C-C.mp4`) are normalized back into canonical order.
- **Extension**: preserved from original filename, lowercased; only `VIDEO_EXTS`
  are considered canonical or processed.
- **Duplicate resolution**: case-insensitive check against current target root
  files (updated across both folder moves and loose-file renames within the same
  batch) and all other sibling items in the same folder (including ignored ad
  clips and non-video siblings); appends `-1`, `-2`, `-3`, ... before the
  extension (e.g., `MIAB-082-1.mp4`, `ATID-518-C-1.mp4`).
- **Skipped (kept untouched)**:
  - Date-format uncensored codes (e.g., `080925-001-CARIB.mp4`,
    `062826_01-10MU.mp4`, `080925-001-CARIB-1080p.mp4`)
  - Special trailing-letter studio codes (e.g., `IBW-992Z.mp4`)
  - Filenames with no recognizable code (and their parent folders are never
    deleted)

---

## Operational Pitfalls & Lessons Learned

1. **115 API ignores `o=user_utime&asc=1`**: It returns the directory's saved
   web sort order instead. Always paginate all items and sort client-side by
   `Number(a.te || a.tu) - Number(b.te || b.tu)` (with deterministic ID
   tie-breaking).
2. **Drive root `cid=0` protection**: `run_all.mjs` refuses `cid=0` so a typo or
   homepage URL cannot flatten the entire 115 Pan drive.
3. **Rename before move & sibling collisions**: Folders often contain a file
   whose target name collides with either a root file or another sibling inside
   the same folder (including an ignored ad clip or non-video file). Always
   resolve collisions against both root files and all siblings in `parentCid`,
   move files already matching their desired name first, rename inside the
   folder, then move to root.
4. **Folders named like files**: 115 allows a folder named `MIAB-082.mp4` to
   coexist alongside a file named `MIAB-082.mp4`. Always distinguish folders via
   `!item.fid`, never by extension.
5. **Case-only rename fallback**: Renaming `miab-464.mp4` -> `MIAB-464.mp4` may
   be rejected by some servers as unchanged/duplicate. `run_batch.js` falls back
   to a 2-step rename (`name.__tmp_<fid>__.ext` -> wait -> `newName`)
   automatically when the failure is not an auth error.
6. **Multi-video folders**: A folder like `JFB-180` may contain multiple main
   videos (`JFB-180.mp4`, `JFB-180-1.mp4`). All qualifying videos are moved and
   verified before the folder is deleted, so total root item count can increase
   slightly. If a mid-folder error occurs, the folder is never deleted and
   `--resume` safely finishes the remaining video(s).
7. **Large ad clips (`> 50 MB` / `> 60 s`)**: Promotional videos occasionally
   exceed the size/duration filter (e.g., `★★★...XUU630.COM.mp4`). Embedded
   domain stripping ensures the domain is not misparsed as a code, so the parent
   folder is safely skipped and reported for manual review rather than deleted.
8. **Auth, captcha, and HTML redirects**: Session expiration or risk checks can
   return JSON auth error codes (`errno: 99` or `990000..990099`), HTTP
   `401`/`403`, a redirect to `passport.115.com`, or an HTTP 200 HTML page.
   `run_batch.js` detects all four without wasting retries on 4xx errors, calls
   `task.handOff()`, emits `__BATCH_NEEDS_LOGIN__`, and exits with code `2`.
9. **Dry-run vs live state isolation**: `--dry-run` defaults to
   `115_organize_dryrun_<cid>.json` while live runs default to
   `115_organize_state_<cid>.json`. `--resume` cannot be combined with
   `--dry-run` (use a larger `--batch-size` to preview more items) and rejects
   CID or mode mismatches so live audit logs are never overwritten or polluted.
10. **Mid-batch checkpointing & root map synchronization**: In live mode,
    `run_batch.js` atomically checkpoints `state.json` on initial count capture,
    after each newly discovered skip, and after each completed item so a
    mid-batch timeout or browser crash preserves `initialCounts`, completed
    audit records, and `skippedIds` for `--resume`. After each live folder move
    verification (`listDirAll(TARGET_CID)`), `rootNameMap` is rebuilt from the
    fresh listing so subsequent items in the same batch stay synchronized
    against concurrent external changes.
11. **`ego-browser nodejs` quirks & SPA UI reload**:
    - `console.log()` output is written to **`stderr`**, not `stdout`. Always
      parse markers from combined `stdout + stderr`.
    - Scripts do not inherit shell environment variables; `run_all.mjs` prepends
      `const CONFIG = {...};` directly to `run_batch.js`.
    - Never call `task.finish()` after a failed batch or login handoff; only
      finish on clean completion.
    - After `targetPage.reload()`, `run_all.mjs` waits until `"正在验证访问权限"`
      is absent **and** the 115 SPA renders a count string
      (`\d+个文件夹[，,\s]*\d+个文件`, `\d+个文件`, or `\d+个文件夹`) before
      extracting the UI count (preferring the full match and falling back to
      single-type counts).
