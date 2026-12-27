import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  buildRootNameMap,
  getAvoidSetForRootFile,
  isAuthErrorResponse,
  isLoginUrl,
  parseBatchResultMarker,
  parseJsonResponse,
  parseTargetName,
  planFolderActions,
  resolveCollision,
  sortItemsOldestFirst,
  summarizeState,
} from "../scripts/parse_lib.mjs";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUN_ALL_PATH = path.resolve(__dirname, "../scripts/run_all.mjs");
const RUN_BATCH_PATH = path.resolve(__dirname, "../scripts/run_batch.js");
const PARSE_LIB_PATH = path.resolve(__dirname, "../scripts/parse_lib.mjs");

describe("sortItemsOldestFirst", () => {
  it("sorts by te/tu ascending with deterministic ID tie-breaking", () => {
    const items = [
      { fid: "30", te: "2000" },
      { cid: "20", tu: "1000" },
      { fid: "10", te: "1000" },
    ];
    const sorted = sortItemsOldestFirst(items);
    assert.deepEqual(
      sorted.map((x) => x.fid || x.cid),
      ["10", "20", "30"],
    );
  });
});

describe("planFolderActions & root collision tracking", () => {
  it("avoids collision with an ignored ad clip inside the same folder", () => {
    const rootNameMap = buildRootNameMap([]);
    const folder = { cid: "dir1", n: "PRTD-033" };
    const siblingNamesByDir = new Map([
      [
        "dir1",
        new Map([
          ["f_main", "4k2.com@prtd-033.mp4"],
          ["f_ad", "prtd-033.mp4"], // ignored ad clip already has target name inside same folder
        ]),
      ],
    ]);

    const res = planFolderActions(
      folder,
      {
        files: [{ fid: "f_main", n: "4k2.com@prtd-033.mp4", relPath: "4k2.com@prtd-033.mp4", parentCid: "dir1" }],
        ignoredAds: [{ fid: "f_ad", n: "PRTD-033.mp4", relPath: "PRTD-033.mp4", parentCid: "dir1" }],
        siblingNamesByDir,
      },
      rootNameMap,
    );

    assert.equal(res.action, "flatten");
    assert.equal(res.plans.length, 1);
    assert.equal(res.plans[0].finalName, "PRTD-033-1.mp4");
    assert.equal(res.plans[0].collisionRenamed, true);
  });

  it("moves already-canonical sibling first in multi-video folders to prevent rename clash", () => {
    const rootNameMap = buildRootNameMap([]);
    const folder = { cid: "dir2", n: "JFB-180" };
    const files = [
      { fid: "f1", n: "4k2.com@jfb-180.mp4", relPath: "4k2.com@jfb-180.mp4", parentCid: "dir2" },
      { fid: "f2", n: "JFB-180.mp4", relPath: "JFB-180.mp4", parentCid: "dir2" },
    ];
    const res = planFolderActions(folder, { files }, rootNameMap);
    assert.equal(res.action, "flatten");
    assert.deepEqual(
      res.plans.map((p) => [p.file.fid, p.finalName, p.collisionRenamed]),
      [
        ["f2", "JFB-180.mp4", false],
        ["f1", "JFB-180-1.mp4", true],
      ],
    );
  });

  it("handles folder-move followed by loose-file rename with the same code in one batch", () => {
    const rootItems = [{ fid: "loose1", n: "hhd800.com@ABC-123.mp4" }];
    const rootNameMap = buildRootNameMap(rootItems);

    const folderPlan = planFolderActions(
      { cid: "dir3", n: "ABC-123" },
      {
        files: [{ fid: "f_in_dir", n: "4k2.com@ABC-123.mp4", relPath: "4k2.com@ABC-123.mp4", parentCid: "dir3" }],
      },
      rootNameMap,
    );
    assert.equal(folderPlan.action, "flatten");
    assert.equal(folderPlan.plans[0].finalName, "ABC-123.mp4");

    // Simulate applying folder move to rootNameMap
    rootNameMap.set("f_in_dir", folderPlan.plans[0].finalName.toLowerCase());

    // Now rename loose root file in the same batch (must see ABC-123.mp4 from folder move!)
    const parsed = parseTargetName("hhd800.com@ABC-123.mp4");
    const avoid = getAvoidSetForRootFile(rootNameMap, "loose1");
    const looseFinal = resolveCollision(parsed.target, avoid);
    assert.equal(looseFinal, "ABC-123-1.mp4");
  });

  it("handles two colliding loose root files in dry-run without mutating rootItems", () => {
    const rootItems = [
      { fid: "r1", n: "4k2.com@ABC-123.mp4" },
      { fid: "r2", n: "hhd800.com@ABC-123.mp4" },
    ];
    const rootNameMap = buildRootNameMap(rootItems);

    const f1 = resolveCollision(
      parseTargetName(rootItems[0].n).target,
      getAvoidSetForRootFile(rootNameMap, "r1"),
    );
    assert.equal(f1, "ABC-123.mp4");
    rootNameMap.set("r1", f1.toLowerCase());

    const f2 = resolveCollision(
      parseTargetName(rootItems[1].n).target,
      getAvoidSetForRootFile(rootNameMap, "r2"),
    );
    assert.equal(f2, "ABC-123-1.mp4");
  });

  it("skips empty/ad-only folders and folders containing any unparseable video", () => {
    const rootNameMap = buildRootNameMap([]);

    const adOnly = planFolderActions(
      { cid: "d1", n: "ad_folder" },
      { files: [], ignoredAds: [{ fid: "a1", n: "promo.mp4" }] },
      rootNameMap,
    );
    assert.equal(adOnly.action, "skip");
    assert.match(adOnly.reason, /only ad clips \(1\)/);

    const unparseable = planFolderActions(
      { cid: "d2", n: "mixed_folder" },
      {
        files: [
          { fid: "v1", n: "PRTD-033.mp4", relPath: "PRTD-033.mp4", parentCid: "d2" },
          { fid: "v2", n: "★★★XUU630.COM.mp4", relPath: "★★★XUU630.COM.mp4", parentCid: "d2" },
        ],
      },
      rootNameMap,
    );
    assert.equal(unparseable.action, "skip");
    assert.match(unparseable.reason, /unparseable video/);
  });
});

describe("auth, JSON, marker, and summary helpers", () => {
  it("detects login URLs, auth error JSON, and HTML login redirects", () => {
    assert.equal(isLoginUrl("https://passport.115.com/?goto=..."), true);
    assert.equal(isLoginUrl("https://115.com/storage/allfiles?cid=123"), false);

    assert.equal(isAuthErrorResponse({ state: false, errno: 99 }), true);
    assert.equal(isAuthErrorResponse({ state: false, error: "请重新登录" }), true);
    assert.equal(isAuthErrorResponse({ state: true }), false);
    assert.equal(isAuthErrorResponse({ state: false, error: "duplicate name" }), false);

    assert.throws(
      () =>
        parseJsonResponse(
          { status: 200, url: "https://passport.115.com/login", body: "<html>请登录</html>" },
          "listDir",
        ),
      (err) => err.needsLogin === true,
    );

    assert.throws(
      () => parseJsonResponse({ status: 500, url: "https://webapi.115.com/files", body: "bad" }),
      (err) => !err.needsLogin,
    );
  });

  it("parses the last __BATCH_RESULT__ marker from combined output", () => {
    const output = `some log\n__BATCH_RESULT__:{"ok":true,"batch":1,"done":false}\ntrailing`;
    assert.deepEqual(parseBatchResultMarker(output), { ok: true, batch: 1, done: false });
    assert.equal(parseBatchResultMarker("no marker here"), null);
  });

  it("summarizes state with exact operational totals", () => {
    const summary = summarizeState(
      {
        cid: "123",
        dryRun: false,
        batches: 2,
        initialCounts: { total: 10, dirs: 3, files: 7 },
        lastCounts: { total: 9, dirs: 1, files: 8 },
        executed: [
          { type: "DIR", movedCount: 2, ignoredAdsCount: 1, collisionRenames: 1 },
          { type: "DIR", movedCount: 1, ignoredAdsCount: 0, collisionRenames: 0 },
          { type: "FILE", collisionRenamed: true },
          { type: "FILE", collisionRenamed: false },
        ],
        skipped: [{ type: "DIR", id: "d9" }],
        errors: [],
        done: true,
      },
      "/tmp/state.json",
    );

    assert.equal(summary.foldersFlattened, 2);
    assert.equal(summary.videosMoved, 3);
    assert.equal(summary.looseFilesRenamed, 2);
    assert.equal(summary.adsDiscarded, 1);
    assert.equal(summary.duplicateRenames, 2);
    assert.equal(summary.skippedCount, 1);
    assert.equal(summary.statePath, "/tmp/state.json");
  });
});

describe("run_all.mjs CLI validation (offline)", () => {
  async function runCli(args) {
    try {
      const { stdout, stderr } = await execFileAsync("node", [RUN_ALL_PATH, ...args]);
      return { code: 0, stdout, stderr };
    } catch (err) {
      return { code: err.code, stdout: err.stdout || "", stderr: err.stderr || "" };
    }
  }

  it("prints help and exits 0", async () => {
    const res = await runCli(["--help"]);
    assert.equal(res.code, 0);
    assert.match(res.stdout, /Usage: node run_all\.mjs --cid/);
  });

  it("rejects missing --cid, cid=0 drive root, and invalid numeric flags", async () => {
    const missing = await runCli([]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /--cid <id\|url> is required/);

    const rootCid = await runCli(["--cid", "0"]);
    assert.equal(rootCid.code, 1);
    assert.match(rootCid.stderr, /drive root \(cid=0\)/);

    const badBatch = await runCli(["--cid", "12345", "--batch-size", "0"]);
    assert.equal(badBatch.code, 1);
    assert.match(badBatch.stderr, /Invalid value for --batch-size/);

    const badPause = await runCli(["--cid", "12345", "--pause=-5"]);
    assert.equal(badPause.code, 1);
    assert.match(badPause.stderr, /Invalid value for --pause/);

    const nonNumPause = await runCli(["--cid", "12345", "--pause", "abc"]);
    assert.equal(nonNumPause.code, 1);
    assert.match(nonNumPause.stderr, /Invalid value for --pause/);
  });

  it("rejects --dry-run combined with --resume, and rejects CID or mode mismatches on --resume", async () => {
    const dryResume = await runCli(["--cid", "123", "--dry-run", "--resume"]);
    assert.equal(dryResume.code, 1);
    assert.match(dryResume.stderr, /--resume cannot be combined with --dry-run/);

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "115-org-test-"));
    try {
      const liveStateFile = path.join(tmpDir, "live_state.json");
      await fs.writeFile(
        liveStateFile,
        JSON.stringify({ cid: "999", dryRun: false, batches: 1, executed: [], skipped: [], errors: [] }),
        "utf8",
      );

      const wrongCid = await runCli(["--cid", "123", "--resume", "--state", liveStateFile]);
      assert.equal(wrongCid.code, 1);
      assert.match(wrongCid.stderr, /state CID is 999/);

      const dryStateFile = path.join(tmpDir, "dry_state.json");
      await fs.writeFile(
        dryStateFile,
        JSON.stringify({ cid: "999", dryRun: true, batches: 1, executed: [], skipped: [], errors: [] }),
        "utf8",
      );

      const wrongMode = await runCli(["--cid", "999", "--resume", "--state", dryStateFile]);
      assert.equal(wrongMode.code, 1);
      assert.match(wrongMode.stderr, /state mode is dry-run/);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("run_batch.js end-to-end execution with mocked 115 API", () => {
  async function runBatchWithMock({ config, scenario }) {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "115-batch-test-"));
    const statePath = config?.nestedState
      ? path.join(tmpDir, "nested", "dir", "state.json")
      : path.join(tmpDir, "state.json");
    const harnessPath = path.join(tmpDir, "harness.mjs");
    const batchBody = await fs.readFile(RUN_BATCH_PATH, "utf8");

    const fullConfig = {
      cid: "100",
      libPath: PARSE_LIB_PATH,
      statePath,
      spaceName: "115-test",
      batchSize: 10,
      opDelayMs: 0,
      retryDelaysMs: [1, 1],
      dryRun: false,
      includeRootFiles: true,
      adSizeMB: 50,
      adDurationSec: 60,
      ...config,
    };

    const harness = `
const SCENARIO = ${JSON.stringify(scenario)};
const fsState = structuredClone(SCENARIO.dirs);
const calls = [];
const gotos = [];
let handedOff = false;
let transient429Count = 0;

function findItemByFid(fid) {
  for (const [cid, items] of Object.entries(fsState)) {
    const idx = items.findIndex((x) => String(x.fid) === String(fid));
    if (idx !== -1) return { cid, idx, item: items[idx] };
  }
  return null;
}

const mockPage = {
  label: "p1",
  _url: SCENARIO.initialUrl || "https://115.com/storage/allfiles?cid=${fullConfig.cid}&mode=wangpan",
  async url() { return this._url; },
  async goto(u) { gotos.push(u); this._url = SCENARIO.redirectUrl || u; },
  async waitForFunction() { return true; },
  async fetch(url, opts = {}) {
    const method = (opts.method || "GET").toUpperCase();
    calls.push({ method, url, body: opts.body || null, timeout: opts.timeout });

    if (SCENARIO.failOnceWith429On && url.includes(SCENARIO.failOnceWith429On) && transient429Count === 0) {
      transient429Count++;
      return { ok: false, status: 429, url, body: "rate limited" };
    }
    if (SCENARIO.failWithStatusOn && url.includes(SCENARIO.failWithStatusOn.match)) {
      return {
        ok: false,
        status: SCENARIO.failWithStatusOn.status,
        url: SCENARIO.failWithStatusOn.url || url,
        body: SCENARIO.failWithStatusOn.body || "error",
      };
    }
    if (SCENARIO.failWithHtmlOn && url.includes(SCENARIO.failWithHtmlOn)) {
      return { ok: true, status: 200, url: "https://passport.115.com/login", body: "<html>请登录</html>" };
    }
    if (SCENARIO.failWithAuthErrnoOn && url.includes(SCENARIO.failWithAuthErrnoOn)) {
      return { ok: true, status: 200, url, body: JSON.stringify({ state: false, errno: 99, error: "请重新登录" }) };
    }

    if (SCENARIO.killOnFetchMatch && url.includes(SCENARIO.killOnFetchMatch.url) && (!SCENARIO.killOnFetchMatch.body || String(opts.body || "").includes(SCENARIO.killOnFetchMatch.body))) {
      process.exit(137);
    }

    if (url.startsWith("https://webapi.115.com/files?")) {
      const u = new URL(url);
      const cid = u.searchParams.get("cid");
      const offset = Number(u.searchParams.get("offset") || 0);
      const limit = Number(u.searchParams.get("limit") || 1150);
      if (SCENARIO.injectOnVerifyRootList && cid === String(SCENARIO.injectOnVerifyRootList.cid) && calls.some((c) => c.url.endsWith("/files/move"))) {
        const item = SCENARIO.injectOnVerifyRootList.item;
        if (!(fsState[cid] || []).some((x) => String(x.fid) === String(item.fid))) {
          fsState[cid] = fsState[cid] || [];
          fsState[cid].push(item);
        }
      }
      const all = fsState[cid] || [];
      const pageSize = SCENARIO.fakePageSize || limit;
      const slice = all.slice(offset, offset + pageSize);
      return { ok: true, status: 200, url, body: JSON.stringify({ state: true, count: all.length, data: slice }) };
    }

    if (url === "https://webapi.115.com/files/batch_rename") {
      const params = new URLSearchParams(opts.body);
      for (const [k, newName] of params.entries()) {
        const m = k.match(/^files_new_name\\[(.+)\\]$/);
        if (!m) continue;
        const fid = m[1];
        const found = findItemByFid(fid);
        if (!found) return { ok: true, status: 200, url, body: JSON.stringify({ state: false, error: "not found" }) };
        // Simulate case-only rename rejection on direct rename
        if (SCENARIO.rejectCaseOnlyRename && found.item.n !== newName && found.item.n.toLowerCase() === newName.toLowerCase()) {
          return { ok: true, status: 200, url, body: JSON.stringify({ state: false, error: "same name" }) };
        }
        // Reject duplicate file name within same directory (files namespace only, matching 115)
        const clash = fsState[found.cid].some((x) => x.fid && String(x.fid) !== String(fid) && x.n.toLowerCase() === newName.toLowerCase());
        if (clash) {
          return { ok: true, status: 200, url, body: JSON.stringify({ state: false, error: "duplicate name in dir" }) };
        }
        found.item.n = newName;
      }
      return { ok: true, status: 200, url, body: JSON.stringify({ state: true }) };
    }

    if (url === "https://webapi.115.com/files/move") {
      const params = new URLSearchParams(opts.body);
      const pid = params.get("pid");
      const fid = params.get("fid[0]");
      const found = findItemByFid(fid);
      if (!found) return { ok: true, status: 200, url, body: JSON.stringify({ state: false, error: "not found" }) };
      if (!SCENARIO.dropMoveSilently) {
        fsState[found.cid].splice(found.idx, 1);
        fsState[pid] = fsState[pid] || [];
        fsState[pid].push(found.item);
      }
      return { ok: true, status: 200, url, body: JSON.stringify({ state: true }) };
    }

    if (url === "https://webapi.115.com/rb/delete") {
      const params = new URLSearchParams(opts.body);
      const pid = params.get("pid");
      const folderCid = params.get("fid[0]");
      const idx = (fsState[pid] || []).findIndex((x) => !x.fid && String(x.cid) === String(folderCid));
      if (idx !== -1) fsState[pid].splice(idx, 1);
      delete fsState[folderCid];
      return { ok: true, status: 200, url, body: JSON.stringify({ state: true }) };
    }

    return { ok: false, status: 404, url, body: "not found" };
  },
};

const mockTask = {
  async pages() { return [mockPage]; },
  async newPage() { return mockPage; },
  async handOff() { handedOff = true; },
};

globalThis.listTaskSpaces = async () => [];
globalThis.createTaskSpace = async () => mockTask;
globalThis.claimTaskSpace = async () => mockTask;
globalThis.takeOverTaskSpace = async () => mockTask;
globalThis.useTaskSpace = async () => mockTask;

const CONFIG = ${JSON.stringify(fullConfig)};
${batchBody}

console.log("__MOCK_INSPECT__:" + JSON.stringify({ calls, gotos, fsState, handedOff }));
`;

    await fs.writeFile(harnessPath, harness, "utf8");
    let code = 0;
    let stdout = "";
    let stderr = "";
    try {
      const res = await execFileAsync("node", [harnessPath]);
      stdout = res.stdout || "";
      stderr = res.stderr || "";
    } catch (err) {
      code = err.code ?? 1;
      stdout = err.stdout || "";
      stderr = err.stderr || "";
    }

    let state = null;
    try {
      state = JSON.parse(await fs.readFile(statePath, "utf8"));
    } catch {
      // may not exist
    }
    const inspectMatch = `${stdout}\n${stderr}`.match(/__MOCK_INSPECT__:(\{[^\r\n]+\})/);
    const inspect = inspectMatch ? JSON.parse(inspectMatch[1]) : null;
    await fs.rm(tmpDir, { recursive: true, force: true });
    return { code, stdout, stderr, state, inspect };
  }

  it("flattens folder with colliding ad clip, resolves same-batch loose-file collision, handles 2-step case rename, and audits trailing skipped files", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };
    const adClip = { s: 10 * 1024 ** 2, play_long: 20 };

    const res = await runBatchWithMock({
      scenario: {
        rejectCaseOnlyRename: true,
        dirs: {
          "100": [
            { cid: "200", n: "PRTD-033", te: "1000" },
            { fid: "f_loose_clash", n: "hhd800.com@PRTD-033.mp4", ico: "mp4", te: "2000", ...bigVideo },
            { fid: "f_case", n: "miab-464.mp4", ico: "mp4", te: "3000", ...bigVideo },
            { fid: "f_skip", n: "080925-001-CARIB.mp4", ico: "mp4", te: "4000", ...bigVideo },
          ],
          "200": [
            { fid: "f_vid", n: "4k2.com@prtd-033.mp4", ico: "mp4", te: "1000", ...bigVideo },
            { fid: "f_ad", n: "PRTD-033.mp4", ico: "mp4", te: "1001", ...adClip },
          ],
        },
      },
    });

    assert.equal(res.code, 0, res.stderr);
    const resultMarker = parseBatchResultMarker(`${res.stdout}\n${res.stderr}`);
    assert.equal(resultMarker.ok, true);
    assert.equal(resultMarker.done, true);

    // Folder 200 deleted after verification, videos in root without clash
    const rootNames = res.inspect.fsState["100"].map((x) => x.n).sort();
    assert.deepEqual(rootNames, [
      "080925-001-CARIB.mp4",
      "MIAB-464.mp4",
      "PRTD-033-1.mp4", // renamed around colliding ad clip inside folder 200
      "PRTD-033.mp4", // loose file had no clash with PRTD-033-1.mp4!
    ]);

    // 2-step case-only rename happened for miab-464.mp4 -> .__tmp__ -> MIAB-464.mp4
    const renameCalls = res.inspect.calls.filter((c) => c.url.endsWith("/files/batch_rename"));
    assert.ok(renameCalls.some((c) => c.body.includes("__tmp_")));

    const summary = summarizeState(res.state);
    assert.equal(summary.foldersFlattened, 1);
    assert.equal(summary.videosMoved, 1);
    assert.equal(summary.looseFilesRenamed, 2);
    assert.equal(summary.adsDiscarded, 1);
    assert.equal(summary.duplicateRenames, 1);
    assert.equal(summary.skippedCount, 1);
    assert.equal(res.state.skipped[0].name, "080925-001-CARIB.mp4");
  });

  it("never performs POST mutations in dry-run mode", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };
    const res = await runBatchWithMock({
      config: { dryRun: true },
      scenario: {
        dirs: {
          "100": [
            { fid: "r1", n: "4k2.com@ABC-123.mp4", ico: "mp4", te: "1000", ...bigVideo },
            { fid: "r2", n: "hhd800.com@ABC-123.mp4", ico: "mp4", te: "2000", ...bigVideo },
          ],
        },
      },
    });

    assert.equal(res.code, 0, res.stderr);
    const postCalls = res.inspect.calls.filter((c) => c.method === "POST");
    assert.equal(postCalls.length, 0);
    assert.deepEqual(
      res.state.executed.map((x) => x.target),
      ["ABC-123.mp4", "ABC-123-1.mp4"],
    );
  });

  it("aborts without deleting folder if post-move verification detects missing file", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };
    const res = await runBatchWithMock({
      scenario: {
        dropMoveSilently: true,
        dirs: {
          "100": [{ cid: "200", n: "PRTD-033", te: "1000" }],
          "200": [{ fid: "f_vid", n: "PRTD-033.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });

    assert.equal(res.code, 1);
    assert.match(res.stderr, /SAFETY ABORT/);
    const deleteCalls = res.inspect.calls.filter((c) => c.url.endsWith("/rb/delete"));
    assert.equal(deleteCalls.length, 0);
    assert.equal(res.inspect.fsState["100"].length, 1); // folder 200 still intact
  });

  it("calls task.handOff(), emits __BATCH_NEEDS_LOGIN__, and exits 2 on auth error or HTML login redirect", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    const authErr = await runBatchWithMock({
      scenario: {
        failWithAuthErrnoOn: "/files/batch_rename",
        dirs: {
          "100": [{ fid: "r1", n: "4k2.com@ABC-123.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    assert.equal(authErr.code, 2);
    assert.equal(authErr.inspect.handedOff, true);
    assert.match(`${authErr.stdout}\n${authErr.stderr}`, /__BATCH_NEEDS_LOGIN__/);

    const htmlErr = await runBatchWithMock({
      scenario: {
        failWithHtmlOn: "/files?",
        dirs: { "100": [] },
      },
    });
    assert.equal(htmlErr.code, 2);
    assert.equal(htmlErr.inspect.handedOff, true);
    assert.match(`${htmlErr.stdout}\n${htmlErr.stderr}`, /__BATCH_NEEDS_LOGIN__/);

    // HTTP 403 must fail fast (single request, no retries), hand off, and exit 2
    const http403 = await runBatchWithMock({
      scenario: {
        failWithStatusOn: { match: "/files?", status: 403 },
        dirs: { "100": [] },
      },
    });
    assert.equal(http403.code, 2);
    assert.equal(http403.inspect.handedOff, true);
    assert.equal(http403.inspect.calls.length, 1);
    assert.match(`${http403.stdout}\n${http403.stderr}`, /__BATCH_NEEDS_LOGIN__/);

    // HTTP 404 must fail fast without retrying and exit 1 (not login)
    const http404 = await runBatchWithMock({
      scenario: {
        failWithStatusOn: { match: "/files?", status: 404 },
        dirs: { "100": [] },
      },
    });
    assert.equal(http404.code, 1);
    assert.equal(http404.inspect.handedOff, false);
    assert.equal(http404.inspect.calls.length, 1);
  });

  it("handles nested multi-subdir collisions, file/subfolder same-name coexistence, uppercase extension -1 preservation, 429 retry, exact CID navigation, pagination cap error, and nested state path creation", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    // 1) Nested subdirs with colliding codes + sibling subfolder sharing filename + uppercase extension -1 + 429 retry + prefix-CID initialUrl + nested state dir
    const res = await runBatchWithMock({
      config: { nestedState: true },
      scenario: {
        initialUrl: "https://115.com/storage/allfiles?cid=100999&mode=wangpan",
        rejectCaseOnlyRename: true,
        failOnceWith429On: "/files?",
        dirs: {
          "100": [
            { cid: "200", n: "NestedPack", te: "1000" },
            { cid: "300", n: "SameNameFolder", te: "2000" },
            { fid: "f_upper", n: "MIAB-082-1.MP4", ico: "mp4", te: "3000", ...bigVideo },
          ],
          "200": [
            { cid: "201", n: "subA", te: "1000" },
            { cid: "202", n: "subB", te: "1001" },
          ],
          "201": [{ fid: "f_subA", n: "4k2.com@SSIS-001.mp4", ico: "mp4", te: "1000", ...bigVideo }],
          "202": [{ fid: "f_subB", n: "hhd800.com@SSIS-001.mp4", ico: "mp4", te: "1001", ...bigVideo }],
          "300": [
            { cid: "301", n: "PRTD-033.mp4", te: "2000" }, // subfolder named same as sibling video file!
            { fid: "f_same", n: "PRTD-033.mp4", ico: "mp4", te: "2001", ...bigVideo },
          ],
          "301": [],
        },
      },
    });

    assert.equal(res.code, 0, res.stderr);
    // Must have navigated because cid=100999 !== 100
    assert.equal(res.inspect.gotos.length, 1);
    assert.match(res.inspect.gotos[0], /cid=100&/);
    // All fetch calls passed a bounded timeout
    assert.ok(res.inspect.calls.every((c) => typeof c.timeout === "number" && c.timeout > 0));

    const rootNames = res.inspect.fsState["100"].map((x) => x.n).sort();
    assert.deepEqual(rootNames, [
      "MIAB-082-1.mp4", // preserved -1 on uppercase extension 2-step rename
      "PRTD-033.mp4", // NOT spuriously renamed to PRTD-033-1.mp4 despite sibling subfolder PRTD-033.mp4
      "SSIS-001-1.mp4",
      "SSIS-001.mp4",
    ]);

    // 2) Partial dry-run accurately reports remaining count and done=false
    const partialDry = await runBatchWithMock({
      config: { dryRun: true, batchSize: 1 },
      scenario: {
        dirs: {
          "100": [
            { fid: "r1", n: "4k2.com@ABC-123.mp4", ico: "mp4", te: "1000", ...bigVideo },
            { fid: "r2", n: "hhd800.com@DEF-456.mp4", ico: "mp4", te: "2000", ...bigVideo },
          ],
        },
      },
    });
    assert.equal(partialDry.code, 0, partialDry.stderr);
    const partialMarker = parseBatchResultMarker(`${partialDry.stdout}\n${partialDry.stderr}`);
    assert.equal(partialMarker.done, false);
    assert.equal(partialMarker.remainingFilesNotSkipped, 1);

    // 3) Pagination cap throws instead of silently truncating
    const truncated = await runBatchWithMock({
      config: { maxListPages: 1 },
      scenario: {
        fakePageSize: 1,
        dirs: {
          "100": [
            { fid: "r1", n: "4k2.com@ABC-123.mp4", ico: "mp4", te: "1000", ...bigVideo },
            { fid: "r2", n: "hhd800.com@DEF-456.mp4", ico: "mp4", te: "2000", ...bigVideo },
          ],
        },
      },
    });
    assert.equal(truncated.code, 1);
    assert.match(truncated.stderr, /exceeded max pagination limit/);

    // 4) Resuming when browser tab is sitting on passport.115.com/?goto=...cid=100 navigates away
    const fromPassport = await runBatchWithMock({
      scenario: {
        initialUrl: "https://passport.115.com/?goto=https%3A%2F%2F115.com%2Fstorage%2Fallfiles%3Fcid%3D100",
        dirs: { "100": [] },
      },
    });
    assert.equal(fromPassport.code, 0, fromPassport.stderr);
    assert.equal(fromPassport.inspect.gotos.length, 1);
  });

  it("checkpoints live executed items and discovered skips durably before a mid-batch crash/kill", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    const res = await runBatchWithMock({
      scenario: {
        // Hard-exit mid-batch (like SIGKILL on timeout/crash) when attempting to rename f_boom,
        // bypassing catch{} and batch-end saveState().
        killOnFetchMatch: { url: "/files/batch_rename", body: "files_new_name%5Bf_boom%5D" },
        dirs: {
          "100": [
            { cid: "201", n: "EmptySkipDir", te: "1000" },
            { fid: "f_skip", n: "080925-001-CARIB.mp4", ico: "mp4", te: "1100", ...bigVideo },
            { cid: "202", n: "OkFolder", te: "1200" },
            { fid: "f_ok", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1300", ...bigVideo },
            { fid: "f_boom", n: "hhd800.com@PRTD-033.mp4", ico: "mp4", te: "1400", ...bigVideo },
          ],
          "201": [],
          "202": [{ fid: "f_in_202", n: "4k2.com@SSIS-001.mp4", ico: "mp4", te: "1200", ...bigVideo }],
        },
      },
    });

    assert.equal(res.code, 137);
    assert.ok(res.state, "checkpointed state.json must exist after hard mid-batch kill");
    assert.equal(res.state.done, false);
    assert.deepEqual(res.state.initialCounts, { total: 5, dirs: 2, files: 3 });
    assert.deepEqual(
      res.state.executed.map((x) => [x.type, x.id, x.target]),
      [
        ["DIR", "202", "SSIS-001.mp4"],
        ["FILE", "f_ok", "MIAB-082.mp4"],
      ],
    );
    assert.deepEqual(
      res.state.skipped.map((x) => [x.type, x.id]),
      [
        ["DIR", "201"],
        ["FILE", "f_skip"],
      ],
    );
    assert.deepEqual([...res.state.skippedIds].sort(), ["201", "f_skip"]);
  });

  it("checkpoints initialCounts durably before item 1 mutates 115 Pan", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    const res = await runBatchWithMock({
      scenario: {
        // Hard-kill right on the very first move call (item 1 has not completed yet)
        killOnFetchMatch: { url: "/files/move" },
        dirs: {
          "100": [
            { cid: "200", n: "FirstFolder", te: "1000" },
            { fid: "f_loose", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "2000", ...bigVideo },
          ],
          "200": [{ fid: "f_vid", n: "4k2.com@SSIS-001.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });

    assert.equal(res.code, 137);
    assert.ok(res.state, "initial checkpoint must exist even if killed during item 1");
    assert.deepEqual(res.state.initialCounts, { total: 2, dirs: 1, files: 1 });
    assert.equal(res.state.executed.length, 0);
    assert.equal(res.state.done, false);
  });

  it("refreshes rootNameMap from verified check.data after a live folder move so concurrent root files do not collide", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    const res = await runBatchWithMock({
      scenario: {
        // Simulate an external upload of MIAB-082.mp4 appearing in root by the time folder 200 is verified
        injectOnVerifyRootList: {
          cid: "100",
          item: { fid: "f_external", n: "MIAB-082.mp4", ico: "mp4", te: "9999", ...bigVideo },
        },
        dirs: {
          "100": [
            { cid: "200", n: "FolderFirst", te: "1000" },
            { fid: "f_second", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "2000", ...bigVideo },
          ],
          "200": [{ fid: "f_vid", n: "4k2.com@SSIS-001.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });

    assert.equal(res.code, 0, res.stderr);
    const rootNames = res.inspect.fsState["100"].map((x) => x.n).sort();
    assert.deepEqual(rootNames, [
      "MIAB-082-1.mp4", // avoided collision with externally added MIAB-082.mp4!
      "MIAB-082.mp4",
      "SSIS-001.mp4",
    ]);
  });
});

describe("run_all.mjs orchestration end-to-end with mocked ego-browser CLI", () => {
  async function createFakeEgoBrowser(tmpDir, worldPath, eventsPath) {
    const binDir = path.join(tmpDir, "bin");
    await fs.mkdir(binDir, { recursive: true });
    const fakeBin = path.join(binDir, "ego-browser");
    const script = `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
if (args[0] !== "nodejs" || args[1] !== "-e") {
  console.error("Unexpected fake ego-browser args:", args);
  process.exit(1);
}
const code = args[2];
const worldPath = ${JSON.stringify(worldPath)};
const eventsPath = ${JSON.stringify(eventsPath)};

function loadWorld() { return JSON.parse(fs.readFileSync(worldPath, "utf8")); }
function saveWorld(w) { fs.writeFileSync(worldPath, JSON.stringify(w, null, 2), "utf8"); }
function logEvent(ev) {
  const arr = fs.existsSync(eventsPath) ? JSON.parse(fs.readFileSync(eventsPath, "utf8")) : [];
  arr.push(ev);
  fs.writeFileSync(eventsPath, JSON.stringify(arr, null, 2), "utf8");
}

function findByFid(dirs, fid) {
  for (const [cid, items] of Object.entries(dirs)) {
    const idx = items.findIndex((x) => String(x.fid) === String(fid));
    if (idx !== -1) return { cid, idx, item: items[idx] };
  }
  return null;
}

function makeTask(spaceName) {
  const world = loadWorld();
  const pageMeta = world.pageMeta || { label: "p1", openedBy: "agent" };
  let curUrl = world.pageUrl || "about:blank";
  let uiFrameIdx = 0;
  function getUiFrames(w) {
    if (Array.isArray(w.uiFrames) && w.uiFrames.length > 0) {
      return w.uiFrames;
    }
    const root = w.dirs[w.targetCid] || [];
    const dirs = root.filter((x) => !x.fid).length;
    const files = root.filter((x) => x.fid).length;
    return ["", \`\${dirs}个文件夹，\${files}个文件\`];
  }
  const page = {
    label: pageMeta.label,
    openedBy: pageMeta.openedBy,
    async url() { return curUrl; },
    async goto(u) {
      curUrl = u;
      const w = loadWorld();
      w.pageUrl = u;
      saveWorld(w);
    },
    async reload() {
      uiFrameIdx = 0;
      logEvent({ type: "reload", space: spaceName, label: page.label });
    },
    async waitForFunction(fn) {
      const w = loadWorld();
      const frames = getUiFrames(w);
      // Execute serialized fn in isolated page-like scope (matching Playwright/CDP)
      const evalInPage = new Function("document", \`return (\${fn.toString()})();\`);
      let polls = 0;
      for (let i = uiFrameIdx; i < frames.length; i++) {
        uiFrameIdx = i;
        polls++;
        if (evalInPage({ body: { innerText: frames[i] } })) {
          if (w.recordUiPolls) {
            logEvent({ type: "waitForFunction", polls, matchedFrame: frames[i] });
          }
          return true;
        }
      }
      if (w.recordUiPolls) {
        logEvent({ type: "waitForFunction", polls, matchedFrame: null });
      }
      throw new Error("waitForFunction timed out");
    },
    async evaluate(fn) {
      const w = loadWorld();
      const frames = getUiFrames(w);
      const text = frames[Math.min(uiFrameIdx, frames.length - 1)] ?? "";
      const evalInPage = new Function("document", \`return (\${fn.toString()})();\`);
      return evalInPage({ body: { innerText: text } });
    },
    async fetch(url, opts = {}) {
      const w = loadWorld();
      if (
        w.killOnceOnFetchMatch &&
        url.includes(w.killOnceOnFetchMatch.url) &&
        (!w.killOnceOnFetchMatch.body || String(opts.body || "").includes(w.killOnceOnFetchMatch.body))
      ) {
        w.killOnceOnFetchMatch = null;
        saveWorld(w);
        process.exit(137);
      }
      if (w.forceAuthError) {
        return { ok: true, status: 200, url, body: JSON.stringify({ state: false, errno: 99, error: "请重新登录" }) };
      }
      if (url.startsWith("https://webapi.115.com/files?")) {
        const u = new URL(url);
        const cid = u.searchParams.get("cid");
        const list = w.dirs[cid] || [];
        return { ok: true, status: 200, url, body: JSON.stringify({ state: true, count: list.length, data: list }) };
      }
      if (url === "https://webapi.115.com/files/batch_rename") {
        const params = new URLSearchParams(opts.body);
        for (const [k, newName] of params.entries()) {
          const m = k.match(/^files_new_name\\[(.+)\\]$/);
          if (!m) continue;
          const found = findByFid(w.dirs, m[1]);
          if (found) found.item.n = newName;
        }
        saveWorld(w);
        return { ok: true, status: 200, url, body: JSON.stringify({ state: true }) };
      }
      if (url === "https://webapi.115.com/files/move") {
        const params = new URLSearchParams(opts.body);
        const pid = params.get("pid");
        const fid = params.get("fid[0]");
        const found = findByFid(w.dirs, fid);
        if (found) {
          w.dirs[found.cid].splice(found.idx, 1);
          w.dirs[pid] = w.dirs[pid] || [];
          w.dirs[pid].push(found.item);
          saveWorld(w);
        }
        return { ok: true, status: 200, url, body: JSON.stringify({ state: true }) };
      }
      if (url === "https://webapi.115.com/rb/delete") {
        const params = new URLSearchParams(opts.body);
        const pid = params.get("pid");
        const folderCid = params.get("fid[0]");
        const idx = (w.dirs[pid] || []).findIndex((x) => !x.fid && String(x.cid) === String(folderCid));
        if (idx !== -1) w.dirs[pid].splice(idx, 1);
        delete w.dirs[folderCid];
        saveWorld(w);
        return { ok: true, status: 200, url, body: JSON.stringify({ state: true }) };
      }
      return { ok: false, status: 404, url, body: "not found" };
    },
  };
  return {
    async pages() { return [page]; },
    async newPage() { return page; },
    async handOff() {
      const w = loadWorld();
      w.spaces = w.spaces.map((s) => (s.name === spaceName ? { ...s, ownership: "agentDelegatedToUser" } : s));
      saveWorld(w);
      logEvent({ type: "handOff", space: spaceName });
    },
    async finish(opts) {
      logEvent({ type: "finish", space: spaceName, keep: opts?.keep });
    },
  };
}

globalThis.listTaskSpaces = async () => loadWorld().spaces || [];
globalThis.createTaskSpace = async (name) => {
  const w = loadWorld();
  w.spaces = [...(w.spaces || []), { name, ownership: "agent" }];
  saveWorld(w);
  return makeTask(name);
};
globalThis.useTaskSpace = async (name) => makeTask(name);
globalThis.claimTaskSpace = async (name) => makeTask(name);
globalThis.takeOverTaskSpace = async (name) => makeTask(name);

// ego-browser nodejs writes console.log to stderr; emulate that quirk faithfully!
const origLog = console.log;
console.log = (...a) => console.error(...a);

const tmpScript = path.join(os.tmpdir(), \`fake-ego-\${process.pid}-\${Date.now()}.mjs\`);
fs.writeFileSync(tmpScript, code, "utf8");
try {
  await import(pathToFileURL(tmpScript).href);
} finally {
  fs.rmSync(tmpScript, { force: true });
}
`;
    await fs.writeFile(fakeBin, script, { mode: 0o755 });
    return binDir;
  }

  async function runOrchestrator({ args, world, workDir = null, cleanup = true }) {
    const tmpDir = workDir || (await fs.mkdtemp(path.join(os.tmpdir(), "115-orch-test-")));
    const worldPath = path.join(tmpDir, "world.json");
    const eventsPath = path.join(tmpDir, "events.json");
    const statePath = path.join(tmpDir, "state.json");
    if (world !== undefined) {
      await fs.writeFile(worldPath, JSON.stringify(world, null, 2), "utf8");
    }
    const binDir = await createFakeEgoBrowser(tmpDir, worldPath, eventsPath);
    const env = { ...process.env, PATH: `${binDir}:${process.env.PATH}` };

    let code = 0;
    let stdout = "";
    let stderr = "";
    try {
      const res = await execFileAsync(
        "node",
        [RUN_ALL_PATH, "--state", statePath, "--op-delay", "0", "--pause", "0", ...args],
        { env },
      );
      stdout = res.stdout || "";
      stderr = res.stderr || "";
    } catch (err) {
      code = err.code ?? 1;
      stdout = err.stdout || "";
      stderr = err.stderr || "";
    }

    const events = await fs
      .readFile(eventsPath, "utf8")
      .then(JSON.parse)
      .catch(() => []);
    const finalWorld = JSON.parse(await fs.readFile(worldPath, "utf8"));
    const finalState = await fs
      .readFile(statePath, "utf8")
      .then(JSON.parse)
      .catch(() => null);
    if (cleanup) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
    return { code, stdout, stderr, events, finalWorld, finalState, workDir: tmpDir };
  }

  it("runs multi-batch live loop to completion, reloads tab, keeps managed page, and prints final summary", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };
    const res = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "2", "--max-batches", "0"],
      world: {
        targetCid: "500",
        spaces: [],
        dirs: {
          "500": [
            { cid: "501", n: "FolderA", te: "1000" },
            { fid: "f2", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "2000", ...bigVideo },
            { fid: "f3", n: "hhd800.com@PRTD-033.mp4", ico: "mp4", te: "3000", ...bigVideo },
          ],
          "501": [{ fid: "f1", n: "4k2.com@SSIS-001.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });

    assert.equal(res.code, 0, res.stderr);
    assert.equal(res.finalState.batches, 2);
    assert.equal(res.finalState.done, true);
    assert.deepEqual(
      res.finalWorld.dirs["500"].map((x) => x.n).sort(),
      ["MIAB-082.mp4", "PRTD-033.mp4", "SSIS-001.mp4"],
    );
    assert.deepEqual(res.events, [
      { type: "reload", space: "115-video-organizer", label: "p1" },
      { type: "finish", space: "115-video-organizer", keep: ["p1"] },
    ]);
    assert.match(res.stdout, /Final UI count: 0个文件夹，3个文件/);
    assert.match(res.stdout, /"foldersFlattened": 1/);
    assert.match(res.stdout, /"looseFilesRenamed": 2/);
  });

  it("handles --close-tab, unknown-origin page keep safety, dry-run single-batch clamping, and auth handoff without finish", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    // 1) --close-tab skips reload and passes keep: []
    const closed = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1", "--close-tab"],
      world: {
        targetCid: "500",
        spaces: [],
        dirs: {
          "500": [{ fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    assert.equal(closed.code, 0, closed.stderr);
    assert.deepEqual(closed.events, [{ type: "finish", space: "115-video-organizer", keep: [] }]);

    // 2) Unknown-origin user page does not pass label to finish({ keep })
    const userTab = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1", "--no-reload"],
      world: {
        targetCid: "500",
        spaces: [],
        pageMeta: { label: "p2", openedBy: "unknown" },
        dirs: {
          "500": [{ fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    assert.equal(userTab.code, 0, userTab.stderr);
    assert.deepEqual(userTab.events, [{ type: "finish", space: "115-video-organizer", keep: [] }]);

    // 3) --dry-run with --max-batches 3 clamps to 1 batch, skips reload, and reports remaining count honestly
    const dryRes = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "1", "--max-batches", "3", "--dry-run"],
      world: {
        targetCid: "500",
        spaces: [],
        dirs: {
          "500": [
            { fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo },
            { fid: "f2", n: "hhd800.com@PRTD-033.mp4", ico: "mp4", te: "2000", ...bigVideo },
          ],
        },
      },
    });
    assert.equal(dryRes.code, 0, dryRes.stderr);
    assert.equal(dryRes.finalState.batches, 1);
    assert.equal(dryRes.finalState.done, false);
    assert.match(dryRes.stdout, /Dry-run previewed 1 item\(s\) \(0 dir\(s\) and 1 file\(s\) not yet previewed/);
    assert.deepEqual(dryRes.events, [{ type: "finish", space: "115-video-organizer", keep: ["p1"] }]);

    // 4) Auth error triggers handOff, exits 2, and NEVER calls finish()
    const authRes = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1"],
      world: {
        targetCid: "500",
        spaces: [],
        forceAuthError: true,
        dirs: { "500": [] },
      },
    });
    assert.equal(authRes.code, 2);
    assert.deepEqual(authRes.events, [{ type: "handOff", space: "115-video-organizer" }]);
  });

  it("waits past empty/loading SPA frames after reload and extracts full or single-type UI counts", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    // 1) Multi-frame SPA shell load: empty -> auth overlay -> loading shell -> full count
    const spaFull = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1"],
      world: {
        targetCid: "500",
        spaces: [],
        recordUiPolls: true,
        uiFrames: [
          "",
          "正在验证访问权限... 0个文件夹，1个文件",
          "115网盘 加载中...",
          "全部文件 0个文件夹，1个文件",
        ],
        dirs: {
          "500": [{ fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    const postReloadWait = (events) => {
      const reloadIdx = events.findIndex((e) => e.type === "reload");
      assert.ok(reloadIdx >= 0, "expected a reload event");
      return events.slice(reloadIdx + 1).find((e) => e.type === "waitForFunction");
    };

    assert.equal(spaFull.code, 0, spaFull.stderr);
    assert.match(spaFull.stdout, /Final UI count: 0个文件夹，1个文件/);
    const pollEvFull = postReloadWait(spaFull.events);
    assert.equal(pollEvFull.polls, 4);
    assert.equal(pollEvFull.matchedFrame, "全部文件 0个文件夹，1个文件");

    // 2) Single-type count fallback: files only
    const filesOnly = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1"],
      world: {
        targetCid: "500",
        spaces: [],
        recordUiPolls: true,
        uiFrames: ["", "加载中...", "3个文件"],
        dirs: {
          "500": [{ fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    assert.equal(filesOnly.code, 0, filesOnly.stderr);
    assert.match(filesOnly.stdout, /Final UI count: 3个文件/);
    assert.equal(postReloadWait(filesOnly.events).polls, 3);

    // 3) Single-type count fallback: folders only
    const foldersOnly = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1"],
      world: {
        targetCid: "500",
        spaces: [],
        recordUiPolls: true,
        uiFrames: ["", "2个文件夹"],
        dirs: {
          "500": [{ fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    assert.equal(foldersOnly.code, 0, foldersOnly.stderr);
    assert.match(foldersOnly.stdout, /Final UI count: 2个文件夹/);
    assert.equal(postReloadWait(foldersOnly.events).polls, 2);

    // 4) Comma-formatted counts and Chinese enumeration comma (、)
    const commaCount = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1"],
      world: {
        targetCid: "500",
        spaces: [],
        recordUiPolls: true,
        uiFrames: ["", "加载中...", "2个文件夹、1,234个文件"],
        dirs: {
          "500": [{ fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    assert.equal(commaCount.code, 0, commaCount.stderr);
    assert.match(commaCount.stdout, /Final UI count: 2个文件夹、1,234个文件/);

    // 5) Unavailable count times out cleanly without failing orchestration
    const noCount = await runOrchestrator({
      args: ["--cid", "500", "--batch-size", "5", "--max-batches", "1"],
      world: {
        targetCid: "500",
        spaces: [],
        recordUiPolls: true,
        uiFrames: ["", "暂无文件"],
        dirs: {
          "500": [{ fid: "f1", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1000", ...bigVideo }],
        },
      },
    });
    assert.equal(noCount.code, 0, noCount.stderr);
    assert.match(noCount.stdout, /Final UI count: \(unavailable\)/);
    assert.equal(postReloadWait(noCount.events).matchedFrame, null);
  });

  it("recovers end-to-end from a hard mid-batch kill via --resume without duplicating executed or skipped entries", async () => {
    const bigVideo = { s: 2 * 1024 ** 3, play_long: 3600 };

    // Run 1: killed mid-batch on f_boom after skipping dir 501 + f_skip and completing dir 502 + f_ok
    const run1 = await runOrchestrator({
      cleanup: false,
      args: ["--cid", "500", "--batch-size", "10", "--max-batches", "1"],
      world: {
        targetCid: "500",
        spaces: [],
        killOnceOnFetchMatch: { url: "/files/batch_rename", body: "files_new_name%5Bf_boom%5D" },
        dirs: {
          "500": [
            { cid: "501", n: "EmptySkipDir", te: "1000" },
            { fid: "f_skip", n: "080925-001-CARIB.mp4", ico: "mp4", te: "1100", ...bigVideo },
            { cid: "502", n: "OkFolder", te: "1200" },
            { fid: "f_ok", n: "4k2.com@MIAB-082.mp4", ico: "mp4", te: "1300", ...bigVideo },
            { fid: "f_boom", n: "hhd800.com@PRTD-033.mp4", ico: "mp4", te: "1400", ...bigVideo },
          ],
          "501": [],
          "502": [{ fid: "f_in_502", n: "4k2.com@SSIS-001.mp4", ico: "mp4", te: "1200", ...bigVideo }],
        },
      },
    });

    try {
      assert.equal(run1.code, 1);
      assert.equal(run1.events.length, 0, "must NOT reload or finish task space on mid-batch kill");
      assert.equal(run1.finalState.done, false);
      assert.equal(run1.finalState.executed.length, 2);
      assert.equal(run1.finalState.skipped.length, 2);
      assert.deepEqual(run1.finalState.initialCounts, { total: 5, dirs: 2, files: 3 });

      // Run 2: resume from exact post-crash world and checkpointed state.json
      const run2 = await runOrchestrator({
        workDir: run1.workDir,
        cleanup: false,
        args: ["--cid", "500", "--batch-size", "10", "--max-batches", "0", "--resume"],
      });

      assert.equal(run2.code, 0, run2.stderr);
      assert.equal(run2.finalState.done, true);
      assert.deepEqual(run2.finalState.initialCounts, { total: 5, dirs: 2, files: 3 });
      assert.deepEqual(
        run2.finalState.executed.map((x) => [x.type, x.id, x.target]),
        [
          ["DIR", "502", "SSIS-001.mp4"],
          ["FILE", "f_ok", "MIAB-082.mp4"],
          ["FILE", "f_boom", "PRTD-033.mp4"],
        ],
      );
      assert.deepEqual(
        run2.finalState.skipped.map((x) => [x.type, x.id]),
        [
          ["DIR", "501"],
          ["FILE", "f_skip"],
        ],
      );
      assert.deepEqual([...run2.finalState.skippedIds].sort(), ["501", "f_skip"]);
      const summary = summarizeState(run2.finalState);
      assert.equal(summary.foldersFlattened, 1);
      assert.equal(summary.videosMoved, 1);
      assert.equal(summary.looseFilesRenamed, 2);
      assert.equal(summary.skippedCount, 2);
      assert.deepEqual(
        run2.finalWorld.dirs["500"].map((x) => x.n).sort(),
        ["080925-001-CARIB.mp4", "EmptySkipDir", "MIAB-082.mp4", "PRTD-033.mp4", "SSIS-001.mp4"],
      );
      assert.deepEqual(run2.events, [
        { type: "reload", space: "115-video-organizer", label: "p1" },
        { type: "finish", space: "115-video-organizer", keep: ["p1"] },
      ]);
    } finally {
      await fs.rm(run1.workDir, { recursive: true, force: true });
    }
  });
});
