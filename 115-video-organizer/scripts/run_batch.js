// Executed inside `ego-browser nodejs` by run_all.mjs, which prepends:
// const CONFIG = {
//   cid, libPath, statePath, spaceName, batchSize, opDelayMs,
//   dryRun, includeRootFiles, adSizeMB, adDurationSec
// };

const fs = await import("node:fs/promises");
const path = await import("node:path");
const { pathToFileURL } = await import("node:url");
const lib = await import(pathToFileURL(CONFIG.libPath).href);
const {
  isVideoItem,
  isAdClip,
  parseTargetName,
  resolveCollision,
  sortItemsOldestFirst,
  isLoginUrl,
  isPageOnTargetCid,
  isAuthErrorResponse,
  parseJsonResponse,
  buildRootNameMap,
  getAvoidSetForRootFile,
  planFolderActions,
} = lib;

const TARGET_CID = String(CONFIG.cid);
const STATE_PATH = CONFIG.statePath;
const SPACE_NAME = CONFIG.spaceName || "115-video-organizer";
const BATCH_LIMIT = Number(CONFIG.batchSize || 10);
const OP_DELAY_MS = Number(CONFIG.opDelayMs ?? 1000);
const READ_DELAY_MS = Math.min(OP_DELAY_MS, 250);
const DRY_RUN = Boolean(CONFIG.dryRun);
const INCLUDE_ROOT_FILES = CONFIG.includeRootFiles !== false;
const AD_OPTS = {
  minSizeMB: Number(CONFIG.adSizeMB ?? 50),
  minDurationSec: Number(CONFIG.adDurationSec ?? 60),
};
const MAX_LIST_PAGES = Number(CONFIG.maxListPages || 200);
const MAX_RECURSION_DEPTH = 15;
const FETCH_TIMEOUT_MS = Number(CONFIG.fetchTimeoutMs || 30000);
const RETRY_DELAYS_MS = Array.isArray(CONFIG.retryDelaysMs) ? CONFIG.retryDelaysMs : [10000, 25000];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createFreshState() {
  return {
    cid: TARGET_CID,
    dryRun: DRY_RUN,
    startedAt: new Date().toISOString(),
    batches: 0,
    executed: [],
    skipped: [],
    skippedIds: [],
    errors: [],
    initialCounts: null,
    lastCounts: null,
    done: false,
  };
}

async function loadState() {
  let raw;
  try {
    raw = await fs.readFile(STATE_PATH, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") {
      return createFreshState();
    }
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Corrupted state file at ${STATE_PATH}: ${err.message}`);
  }

  if (String(parsed.cid) !== TARGET_CID) {
    throw new Error(
      `State file CID mismatch: state has cid=${parsed.cid}, requested cid=${TARGET_CID}`,
    );
  }
  if (Boolean(parsed.dryRun) !== DRY_RUN) {
    throw new Error(
      `State file mode mismatch: state is ${parsed.dryRun ? "dry-run" : "live"}, requested ${DRY_RUN ? "dry-run" : "live"}`,
    );
  }
  return parsed;
}

async function saveState(state) {
  await fs.mkdir(path.dirname(STATE_PATH), { recursive: true });
  const tmpPath = `${STATE_PATH}.${process.pid}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(state, null, 2), "utf8");
  await fs.rename(tmpPath, STATE_PATH);
}

let task = null;
let page = null;

async function fetchWithRetry(url, options = {}, retries = RETRY_DELAYS_MS.length) {
  let attempt = 0;
  while (true) {
    let res;
    try {
      res = await page.fetch(url, { timeout: FETCH_TIMEOUT_MS, ...options });
    } catch (err) {
      if (attempt < retries) {
        const waitMs = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)] ?? 10000;
        console.log(`  [retry] network error (${err.message}), waiting ${waitMs}ms...`);
        await sleep(waitMs);
        attempt++;
        continue;
      }
      throw err;
    }

    if (res.status === 429 || res.status >= 500) {
      if (attempt < retries) {
        const waitMs = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)] ?? 10000;
        console.log(`  [retry] HTTP ${res.status} on ${url.slice(0, 60)}, waiting ${waitMs}ms...`);
        await sleep(waitMs);
        attempt++;
        continue;
      }
    }

    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} on ${url}`);
      err.httpStatus = res.status;
      if (res.status === 401 || res.status === 403 || isLoginUrl(res.url)) {
        err.needsLogin = true;
        err.loginUrl = res.url || null;
      }
      throw err;
    }
    return res;
  }
}

async function listDirAll(cid) {
  const all = [];
  let offset = 0;
  const pageSize = 1150;
  let totalCount = 0;
  let truncated = false;
  for (let pageIdx = 0; pageIdx < MAX_LIST_PAGES; pageIdx++) {
    if (offset > 0 && READ_DELAY_MS > 0) {
      await sleep(READ_DELAY_MS);
    }
    const url = `https://webapi.115.com/files?aid=1&cid=${cid}&o=user_utime&asc=1&offset=${offset}&show_dir=1&limit=${pageSize}&snap=0&format=json`;
    const res = await fetchWithRetry(url, { credentials: "include" });
    const json = parseJsonResponse(res, `listDir(${cid})`);
    if (!json.state) {
      const err = new Error(`listDir(${cid}) failed: ${JSON.stringify(json)}`);
      err.apiResponse = json;
      err.needsLogin = isAuthErrorResponse(json);
      throw err;
    }
    totalCount = Number(json.count || 0);
    const data = json.data || [];
    all.push(...data);
    if (data.length === 0 || all.length >= totalCount) break;
    offset += data.length;
    if (pageIdx === MAX_LIST_PAGES - 1 && all.length < totalCount) {
      truncated = true;
    }
  }
  if (truncated) {
    throw new Error(
      `listDir(${cid}) exceeded max pagination limit (${MAX_LIST_PAGES} pages; fetched ${all.length}/${totalCount} items)`,
    );
  }
  return { count: totalCount, data: all };
}

async function listDirRecursive(cid, prefix = "", depth = 0, siblingNamesByDir = new Map()) {
  if (depth > MAX_RECURSION_DEPTH) {
    throw new Error(`Exceeded max folder recursion depth (${MAX_RECURSION_DEPTH}) at ${prefix || cid}`);
  }
  if (depth > 0 && READ_DELAY_MS > 0) {
    await sleep(READ_DELAY_MS);
  }
  const json = await listDirAll(cid);
  const files = [];
  const ignoredAds = [];
  const dirSiblings = new Map();
  siblingNamesByDir.set(String(cid), dirSiblings);

  for (const item of json.data || []) {
    if (item.fid) {
      dirSiblings.set(String(item.fid), String(item.n || "").toLowerCase());
    }
    if (!item.fid) {
      const sub = await listDirRecursive(
        item.cid,
        prefix ? `${prefix}/${item.n}` : item.n,
        depth + 1,
        siblingNamesByDir,
      );
      files.push(...sub.files);
      ignoredAds.push(...sub.ignoredAds);
    } else if (isVideoItem(item)) {
      const entryItem = {
        ...item,
        relPath: prefix ? `${prefix}/${item.n}` : item.n,
        parentCid: String(cid),
      };
      if (isAdClip(item, AD_OPTS)) {
        ignoredAds.push(entryItem);
      } else {
        files.push(entryItem);
      }
    }
  }
  return { files, ignoredAds, siblingNamesByDir };
}

async function postForm(apiPath, params, context) {
  const body = new URLSearchParams(params).toString();
  const res = await fetchWithRetry(`https://webapi.115.com${apiPath}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  return parseJsonResponse(res, context || apiPath);
}

async function renameFileSafe(fid, oldName, newName) {
  if (oldName === newName) return { skipped: true, name: newName };
  let r = await postForm(
    "/files/batch_rename",
    {
      [`files_new_name[${fid}]`]: newName,
      format: "json",
    },
    `rename(${fid})`,
  );
  if (!r.state && !isAuthErrorResponse(r) && oldName.toLowerCase() === newName.toLowerCase()) {
    const dot = newName.lastIndexOf(".");
    const suffix = `.__tmp_${String(fid).slice(-6)}__`;
    const tmpName =
      dot > 0 ? `${newName.slice(0, dot)}${suffix}${newName.slice(dot)}` : `${newName}${suffix}`;
    await sleep(OP_DELAY_MS);
    const r1 = await postForm(
      "/files/batch_rename",
      {
        [`files_new_name[${fid}]`]: tmpName,
        format: "json",
      },
      `rename-tmp(${fid})`,
    );
    if (!r1.state) {
      const err = new Error(`2-step rename (step 1) failed for ${fid}: ${JSON.stringify(r1)}`);
      err.apiResponse = r1;
      err.needsLogin = isAuthErrorResponse(r1);
      throw err;
    }
    await sleep(OP_DELAY_MS);
    r = await postForm(
      "/files/batch_rename",
      {
        [`files_new_name[${fid}]`]: newName,
        format: "json",
      },
      `rename-final(${fid})`,
    );
  }
  if (!r.state) {
    const err = new Error(
      `rename failed for ${fid} (${oldName} -> ${newName}): ${JSON.stringify(r)}`,
    );
    err.apiResponse = r;
    err.needsLogin = isAuthErrorResponse(r);
    throw err;
  }
  return r;
}

async function moveFile(fid, targetPid) {
  const r = await postForm(
    "/files/move",
    {
      pid: targetPid,
      "fid[0]": fid,
      format: "json",
    },
    `move(${fid})`,
  );
  if (!r.state) {
    const err = new Error(`move failed for ${fid}: ${JSON.stringify(r)}`);
    err.apiResponse = r;
    err.needsLogin = isAuthErrorResponse(r);
    throw err;
  }
  return r;
}

async function deleteFolder(folderCid, parentPid) {
  const r = await postForm(
    "/rb/delete",
    {
      "fid[0]": folderCid,
      pid: parentPid,
      ignore_warn: "1",
      format: "json",
    },
    `deleteFolder(${folderCid})`,
  );
  if (!r.state) {
    const err = new Error(`delete folder failed for ${folderCid}: ${JSON.stringify(r)}`);
    err.apiResponse = r;
    err.needsLogin = isAuthErrorResponse(r);
    throw err;
  }
  return r;
}

let state = null;
let batchNum = 1;

try {
  state = await loadState();
  batchNum = state.batches + 1;

  const spaces = await listTaskSpaces();
  const entry = spaces.find((s) => s.name === SPACE_NAME);
  task = !entry
    ? await createTaskSpace(SPACE_NAME)
    : entry.ownership === "user"
      ? await claimTaskSpace(SPACE_NAME)
      : entry.ownership === "agentDelegatedToUser"
        ? await takeOverTaskSpace(SPACE_NAME)
        : await useTaskSpace(SPACE_NAME);

  const existingPages = await task.pages();
  page =
    existingPages.find((p) => p.label === "p1") || existingPages[0] || (await task.newPage());

  const curUrl = await page.url();
  if (!isPageOnTargetCid(curUrl, TARGET_CID)) {
    await page.goto(`https://115.com/storage/allfiles?cid=${TARGET_CID}&mode=wangpan`);
    await page
      .waitForFunction(
        () => !document.body?.innerText?.includes("正在验证访问权限"),
        undefined,
        { timeout: 15000 },
      )
      .catch(() => {});
  }

  const loadedUrl = await page.url();
  if (isLoginUrl(loadedUrl)) {
    const err = new Error(`115 login required (redirected to ${loadedUrl})`);
    err.needsLogin = true;
    err.loginUrl = loadedUrl;
    throw err;
  }

  const skippedIdSet = new Set([
    ...(state.skippedIds || []).map(String),
    ...(state.skipped || []).map((x) => String(x?.id || "")).filter(Boolean),
  ]);
  const initial = await listDirAll(TARGET_CID);
  const rootItems = initial.data || [];
  const initialDirs = rootItems.filter((x) => !x.fid).length;
  const initialFiles = rootItems.filter((x) => x.fid).length;
  if (!state.initialCounts) {
    state.initialCounts = { total: initial.count, dirs: initialDirs, files: initialFiles };
    if (!DRY_RUN) {
      await saveState(state);
    }
  }

  const sorted = sortItemsOldestFirst(rootItems);
  let rootNameMap = buildRootNameMap(rootItems);

  const batchExecuted = [];
  const batchSkipped = [];
  const modeLabel = DRY_RUN ? "DRY-RUN" : "LIVE";
  let scannedDirs = 0;

  console.log(
    `\n=== BATCH ${batchNum} [${modeLabel}] START (dirs=${initialDirs}, files=${initialFiles}, alreadyExecuted=${state.executed.length}, alreadySkipped=${skippedIdSet.size}) ===`,
  );

  for (let i = 0; i < sorted.length && batchExecuted.length < BATCH_LIMIT; i++) {
    const item = sorted[i];
    const isDir = !item.fid;
    const itemId = String(isDir ? item.cid : item.fid);

    if (skippedIdSet.has(itemId)) continue;

    if (!isDir) {
      if (!INCLUDE_ROOT_FILES || !isVideoItem(item)) continue;
      const origName = item.n;
      const parsed = parseTargetName(origName);
      if (parsed.status === "clean") continue;
      if (parsed.status === "skip") {
        const rec = {
          type: "FILE",
          id: itemId,
          name: origName,
          te: item.te,
          reason: parsed.reason,
        };
        batchSkipped.push(rec);
        state.skipped.push(rec);
        skippedIdSet.add(itemId);
        state.skippedIds = [...skippedIdSet];
        if (!DRY_RUN) {
          await saveState(state);
        }
        console.log(`  [SKIP FILE] ${origName} (${parsed.reason})`);
        continue;
      }
      const avoid = getAvoidSetForRootFile(rootNameMap, itemId);
      const finalName = resolveCollision(parsed.target, avoid);
      const collisionRenamed = finalName.toLowerCase() !== parsed.target.toLowerCase();
      console.log(
        `  [${batchExecuted.length + 1}]${DRY_RUN ? " [DRY]" : ""} FILE "${origName}" -> "${finalName}"`,
      );
      if (!DRY_RUN) {
        await renameFileSafe(item.fid, origName, finalName);
        item.n = finalName;
      }
      rootNameMap.set(itemId, finalName.toLowerCase());
      const rec = {
        batch: batchNum,
        dryRun: DRY_RUN,
        type: "FILE",
        id: itemId,
        original: origName,
        target: finalName,
        collisionRenamed,
        te: item.te,
      };
      batchExecuted.push(rec);
      state.executed.push(rec);
      if (!DRY_RUN) {
        await saveState(state);
        await sleep(OP_DELAY_MS);
      }
    } else {
      if (scannedDirs > 0 && READ_DELAY_MS > 0) {
        await sleep(READ_DELAY_MS);
      }
      scannedDirs++;
      const scan = await listDirRecursive(item.cid);
      const folderPlan = planFolderActions(item, scan, rootNameMap, AD_OPTS);
      if (folderPlan.action === "skip") {
        const rec = {
          type: "DIR",
          id: itemId,
          name: item.n,
          te: item.te,
          reason: folderPlan.reason,
        };
        batchSkipped.push(rec);
        state.skipped.push(rec);
        skippedIdSet.add(itemId);
        state.skippedIds = [...skippedIdSet];
        if (!DRY_RUN) {
          await saveState(state);
        }
        console.log(`  [SKIP DIR] "${item.n}" (${folderPlan.reason})`);
        continue;
      }

      console.log(
        `  [${batchExecuted.length + 1}]${DRY_RUN ? " [DRY]" : ""} DIR "${item.n}" (videos=${folderPlan.plans.length}, ads=${scan.ignoredAds.length})`,
      );
      const moved = [];
      for (const p of folderPlan.plans) {
        if (!DRY_RUN) {
          if (p.file.n !== p.finalName) {
            await renameFileSafe(p.file.fid, p.file.n, p.finalName);
            await sleep(OP_DELAY_MS);
          }
          await moveFile(p.file.fid, TARGET_CID);
          await sleep(OP_DELAY_MS);
        }
        rootNameMap.set(String(p.file.fid), p.finalName.toLowerCase());
        moved.push({
          fid: String(p.file.fid),
          original: `${item.n}/${p.file.relPath}`,
          finalName: p.finalName,
          collisionRenamed: p.collisionRenamed,
        });
        console.log(`    -> "${p.file.relPath}" => "${p.finalName}"`);
      }

      if (!DRY_RUN) {
        // Verify ALL moved files exist in target root before deleting folder
        const check = await listDirAll(TARGET_CID);
        const checkById = new Map(
          (check.data || []).filter((x) => x.fid).map((x) => [String(x.fid), x]),
        );
        const missing = moved.filter(
          (m) => !checkById.has(m.fid) || checkById.get(m.fid).n !== m.finalName,
        );
        if (missing.length > 0) {
          throw new Error(
            `SAFETY ABORT: moved files missing in root before deleting folder ${item.cid} ("${item.n}"): ${JSON.stringify(missing)}`,
          );
        }
        rootNameMap = buildRootNameMap(check.data || []);
        await deleteFolder(item.cid, TARGET_CID);
      }

      const rec = {
        batch: batchNum,
        dryRun: DRY_RUN,
        type: "DIR",
        id: itemId,
        folderName: item.n,
        original: moved.map((m) => m.original).join(", "),
        target: moved.map((m) => m.finalName).join(", "),
        movedCount: moved.length,
        ignoredAdsCount: scan.ignoredAds.length,
        collisionRenames: moved.filter((m) => m.collisionRenamed).length,
        te: item.te,
      };
      batchExecuted.push(rec);
      state.executed.push(rec);
      if (!DRY_RUN) {
        await saveState(state);
        await sleep(OP_DELAY_MS);
      }
    }
  }

  const after = DRY_RUN ? initial : await listDirAll(TARGET_CID);
  const afterItems = after.data || [];
  const afterDirs = afterItems.filter((x) => !x.fid).length;
  const afterFiles = afterItems.filter((x) => x.fid).length;
  state.lastCounts = { total: after.count, dirs: afterDirs, files: afterFiles };
  state.batches = batchNum;

  const previewedIdSet = DRY_RUN ? new Set(batchExecuted.map((x) => String(x.id))) : new Set();

  const remainingDirsNotSkipped = afterItems.filter(
    (x) => !x.fid && !skippedIdSet.has(String(x.cid)) && !previewedIdSet.has(String(x.cid)),
  ).length;
  const remainingFilesNotSkipped = INCLUDE_ROOT_FILES
    ? afterItems.filter(
        (x) =>
          x.fid &&
          !skippedIdSet.has(String(x.fid)) &&
          !previewedIdSet.has(String(x.fid)) &&
          isVideoItem(x) &&
          parseTargetName(x.n).status === "rename",
      ).length
    : 0;

  // Record any unvisited skipped root video files in memory before finishing so the audit list is complete
  if (remainingDirsNotSkipped === 0 && remainingFilesNotSkipped === 0 && INCLUDE_ROOT_FILES) {
    for (const x of sortItemsOldestFirst(afterItems)) {
      if (!x.fid || skippedIdSet.has(String(x.fid)) || !isVideoItem(x)) continue;
      const parsed = parseTargetName(x.n);
      if (parsed.status === "skip") {
        const rec = {
          type: "FILE",
          id: String(x.fid),
          name: x.n,
          te: x.te,
          reason: parsed.reason,
        };
        batchSkipped.push(rec);
        state.skipped.push(rec);
        skippedIdSet.add(String(x.fid));
        state.skippedIds = [...skippedIdSet];
        console.log(`  [SKIP FILE] ${x.n} (${parsed.reason})`);
      }
    }
  }

  const done =
    batchExecuted.length === 0 ||
    (remainingDirsNotSkipped === 0 && remainingFilesNotSkipped === 0);
  state.done = done;
  await saveState(state);

  const summary = {
    ok: true,
    dryRun: DRY_RUN,
    batch: batchNum,
    batchExecuted: batchExecuted.length,
    batchSkipped: batchSkipped.length,
    totalExecuted: state.executed.length,
    totalSkipped: state.skipped.length,
    after: state.lastCounts,
    remainingDirsNotSkipped,
    remainingFilesNotSkipped,
    done,
  };
  console.log(`__BATCH_RESULT__:${JSON.stringify(summary)}`);
} catch (err) {
  if (err.needsLogin) {
    if (task) {
      await task.handOff().catch(() => {});
    }
    console.log(
      `__BATCH_NEEDS_LOGIN__:${JSON.stringify({
        cid: TARGET_CID,
        url: err.loginUrl || null,
        message: err.message,
        apiResponse: err.apiResponse || null,
      })}`,
    );
  }
  if (state) {
    state.errors.push({
      batch: batchNum,
      at: new Date().toISOString(),
      needsLogin: Boolean(err.needsLogin),
      message: err.message,
      apiResponse: err.apiResponse || null,
    });
    await saveState(state).catch(() => {});
  }
  console.error(
    `__BATCH_ERROR__:${JSON.stringify({
      ok: false,
      batch: batchNum,
      needsLogin: Boolean(err.needsLogin),
      message: err.message,
      apiResponse: err.apiResponse || null,
    })}`,
  );
  process.exitCode = err.needsLogin ? 2 : 1;
}
