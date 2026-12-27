#!/usr/bin/env node
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import {
  DEFAULT_AD_DURATION_SEC,
  DEFAULT_AD_SIZE_MB,
  extractCidFromInput,
  parseBatchResultMarker,
  summarizeState,
} from "./parse_lib.mjs";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LIB_PATH = path.join(__dirname, "parse_lib.mjs");
const BATCH_SCRIPT_PATH = path.join(__dirname, "run_batch.js");
const SAFETY_MAX_BATCHES = 100;

function printHelp() {
  console.log(`Usage: node run_all.mjs --cid <id|url> [options]

Options:
  --cid <id|url>          Target 115 Pan folder CID or URL (required; cid=0 drive root is blocked)
  --batch-size <n>        Eligible items per batch (default: 10)
  --max-batches <n>       Max batches to run; 0 = run until done, capped at ${SAFETY_MAX_BATCHES}/run (default: 1)
  --pause <sec>           Seconds to wait between batches (default: 10)
  --op-delay <ms>         Milliseconds between mutating API calls (default: 1000)
  --space <name>          ego-browser task space name (default: "115-video-organizer")
  --state <path>          Persistent JSON state path (default: ./115_organize_<state|dryrun>_<cid>.json)
  --folders-only          Process folders only; skip loose videos in target root
  --ad-size-mb <n>        Ignore video clips smaller than N MB (default: ${DEFAULT_AD_SIZE_MB})
  --ad-duration-sec <n>   Ignore video clips shorter than N seconds (default: ${DEFAULT_AD_DURATION_SEC})
  --dry-run               Preview planned actions without modifying 115 Pan
  --resume                Keep existing state file and continue (skipped IDs remembered)
  --no-reload             Do not reload the 115 browser tab when finished
  --close-tab             Close the browser tab on finish instead of keeping it open
  --help                  Show this help and exit
`);
}

function parsePositiveInt(raw, name, { allowZero = false } = {}) {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid value for --${name}: "${raw}"`);
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || (allowZero ? n < 0 : n <= 0)) {
    throw new Error(`Invalid value for --${name}: "${raw}"`);
  }
  return n;
}

function failCli(message, { showHelp = false } = {}) {
  if (showHelp) printHelp();
  console.error(`Error: ${message}`);
  process.exit(1);
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      cid: { type: "string" },
      "batch-size": { type: "string", default: "10" },
      "max-batches": { type: "string", default: "1" },
      pause: { type: "string", default: "10" },
      "op-delay": { type: "string", default: "1000" },
      space: { type: "string", default: "115-video-organizer" },
      state: { type: "string" },
      "folders-only": { type: "boolean", default: false },
      "ad-size-mb": { type: "string", default: String(DEFAULT_AD_SIZE_MB) },
      "ad-duration-sec": { type: "string", default: String(DEFAULT_AD_DURATION_SEC) },
      "dry-run": { type: "boolean", default: false },
      resume: { type: "boolean", default: false },
      "no-reload": { type: "boolean", default: false },
      "close-tab": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  }));
} catch (err) {
  failCli(err.message, { showHelp: true });
}

if (values.help) {
  printHelp();
  process.exit(0);
}

if (!values.cid) {
  failCli("--cid <id|url> is required.", { showHelp: true });
}

let cid;
let batchSize;
let maxBatches;
let pauseSec;
let opDelayMs;
let adSizeMB;
let adDurationSec;

try {
  cid = extractCidFromInput(values.cid);
  if (cid === "0") {
    throw new Error(
      "Refusing to run on 115 Pan drive root (cid=0). Pass a specific subfolder CID or URL.",
    );
  }
  batchSize = parsePositiveInt(values["batch-size"], "batch-size");
  const maxBatchesRaw = parsePositiveInt(values["max-batches"], "max-batches", {
    allowZero: true,
  });
  maxBatches = maxBatchesRaw === 0 ? SAFETY_MAX_BATCHES : maxBatchesRaw;
  pauseSec = parsePositiveInt(values.pause, "pause", { allowZero: true });
  opDelayMs = parsePositiveInt(values["op-delay"], "op-delay", { allowZero: true });
  adSizeMB = parsePositiveInt(values["ad-size-mb"], "ad-size-mb", { allowZero: true });
  adDurationSec = parsePositiveInt(values["ad-duration-sec"], "ad-duration-sec", {
    allowZero: true,
  });
} catch (err) {
  failCli(err.message);
}

const dryRun = Boolean(values["dry-run"]);
const resume = Boolean(values.resume);
if (dryRun && resume) {
  failCli(
    "--resume cannot be combined with --dry-run (dry-run does not modify 115 Pan; increase --batch-size instead to preview more items).",
  );
}
if (dryRun && maxBatches > 1) {
  maxBatches = 1;
}
const defaultStateName = dryRun
  ? `115_organize_dryrun_${cid}.json`
  : `115_organize_state_${cid}.json`;
const statePath = path.resolve(values.state || path.join(process.cwd(), defaultStateName));
const spaceName = values.space;
const batchTimeoutMs = Math.min(
  30 * 60 * 1000,
  Math.max(5 * 60 * 1000, batchSize * Math.max(opDelayMs, 1000) * 8 + 120_000),
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (resume) {
  try {
    const existingRaw = await fs.readFile(statePath, "utf8");
    const existing = JSON.parse(existingRaw);
    if (String(existing.cid) !== cid) {
      failCli(
        `Cannot --resume ${statePath}: state CID is ${existing.cid}, but --cid is ${cid}.`,
      );
    }
    if (Boolean(existing.dryRun) !== dryRun) {
      failCli(
        `Cannot --resume ${statePath}: state mode is ${existing.dryRun ? "dry-run" : "live"}, but current mode is ${dryRun ? "dry-run" : "live"}.`,
      );
    }
  } catch (err) {
    if (!err || err.code !== "ENOENT") {
      failCli(`Invalid state file for --resume (${statePath}): ${err.message}`);
    }
  }
} else {
  await fs.rm(statePath, { force: true });
}

const config = {
  cid,
  libPath: LIB_PATH,
  statePath,
  spaceName,
  batchSize,
  opDelayMs,
  dryRun,
  includeRootFiles: !values["folders-only"],
  adSizeMB,
  adDurationSec,
};

const batchBody = await fs.readFile(BATCH_SCRIPT_PATH, "utf8");
const scriptContent = `const CONFIG = ${JSON.stringify(config)};\n${batchBody}`;

let cleanEnd = false;
let needsLogin = false;

for (let i = 0; i < maxBatches; i++) {
  let stdout = "";
  let stderr = "";
  try {
    const res = await execFileAsync("ego-browser", ["nodejs", "-e", scriptContent], {
      maxBuffer: 20 * 1024 * 1024,
      timeout: batchTimeoutMs,
    });
    stdout = res.stdout || "";
    stderr = res.stderr || "";
  } catch (err) {
    stdout = err.stdout || "";
    stderr = err.stderr || "";
    const combinedErr = `${stdout}\n${stderr}`.trim();
    if (combinedErr) console.error(combinedErr);
    if (combinedErr.includes("__BATCH_NEEDS_LOGIN__")) {
      needsLogin = true;
      console.error(
        "115 Pan login or verification is required. Control has been handed off in ego-browser; complete it, then rerun with --resume.",
      );
    } else {
      const reason = err.code ?? err.signal ?? "unknown";
      console.error(`Batch iteration ${i + 1} failed (${reason}): ${err.message}`);
    }
    process.exitCode = needsLogin ? 2 : 1;
    break;
  }

  // ego-browser nodejs writes console.log() output to stderr; always combine both streams
  const combined = `${stdout}\n${stderr}`.trim();
  if (combined) console.log(combined);

  let result = null;
  try {
    result = parseBatchResultMarker(combined);
  } catch (err) {
    console.error(`Failed to parse __BATCH_RESULT__ marker: ${err.message}`);
    process.exitCode = 1;
    break;
  }
  if (!result) {
    console.error("Missing __BATCH_RESULT__ marker, stopping.");
    process.exitCode = 1;
    break;
  }
  if (dryRun) {
    cleanEnd = true;
    console.log(
      result.done
        ? `\nDry-run previewed all ${result.batchExecuted} eligible item(s).`
        : `\nDry-run previewed ${result.batchExecuted} item(s) (${result.remainingDirsNotSkipped} dir(s) and ${result.remainingFilesNotSkipped} file(s) not yet previewed; increase --batch-size to preview more).`,
    );
    break;
  }
  if (result.done || i === maxBatches - 1) {
    cleanEnd = true;
    console.log(
      result.done
        ? `\nCompleted (live) after ${result.batch} batch(es).`
        : `\nStopped cleanly after reaching --max-batches=${maxBatches} (total batches so far: ${result.batch}). Rerun with --resume to continue.`,
    );
    break;
  }
  console.log(`Waiting ${pauseSec}s before next batch...`);
  await sleep(pauseSec * 1000);
}

// Reload tab & finish task space ONLY when the loop ended cleanly (never on error/login pause)
if (cleanEnd && !needsLogin) {
  try {
    const closeTab = Boolean(values["close-tab"]);
    const doReload = !dryRun && !values["no-reload"] && !closeTab;
    const finishCode = `
const spaces = await listTaskSpaces();
const entry = spaces.find(s => s.name === ${JSON.stringify(spaceName)});
if (entry && entry.ownership !== "agentDelegatedToUser") {
  const task = entry.ownership === "user"
    ? await claimTaskSpace(${JSON.stringify(spaceName)})
    : await useTaskSpace(${JSON.stringify(spaceName)});
  const pages = await task.pages();
  const targetPage = pages.find(p => p.label === "p1") || pages[0];
  if (${JSON.stringify(doReload)} && targetPage) {
    await targetPage.reload();
    await targetPage.waitForFunction(() => {
      const text = document.body?.innerText || "";
      return !text.includes("正在验证访问权限") && /(?:\\d+(?:,\\d{3})*个文件夹[，,、\\s]*\\d+(?:,\\d{3})*个文件(?!夹)|\\d+(?:,\\d{3})*个文件夹|\\d+(?:,\\d{3})*个文件(?!夹))/.test(text);
    }, undefined, { timeout: 10000 }).catch(() => {});
    const uiCount = await targetPage.evaluate(() => {
      const text = document.body?.innerText || "";
      if (text.includes("正在验证访问权限")) return null;
      const match =
        text.match(/\\d+(?:,\\d{3})*个文件夹[，,、\\s]*\\d+(?:,\\d{3})*个文件(?!夹)/)?.[0] ||
        text.match(/\\d+(?:,\\d{3})*个文件夹/)?.[0] ||
        text.match(/\\d+(?:,\\d{3})*个文件(?!夹)/)?.[0] ||
        null;
      return match ? match.replace(/\\s+/g, " ") : null;
    });
    console.log("Final UI count:", uiCount ?? "(unavailable)");
  }
  const keepList =
    ${JSON.stringify(closeTab)} || !targetPage?.label || targetPage.openedBy === "unknown"
      ? []
      : [targetPage.label];
  await task.finish({ keep: keepList });
}
`;
    const res = await execFileAsync("ego-browser", ["nodejs", "-e", finishCode], { timeout: 60000 });
    const out = `${res.stdout || ""}\n${res.stderr || ""}`.trim();
    if (out) console.log(out);
  } catch (err) {
    console.error("Warning during final reload/finish:", err.message);
  }
}

// Print final summary from state file
try {
  const state = JSON.parse(await fs.readFile(statePath, "utf8"));
  console.log(JSON.stringify(summarizeState(state, statePath), null, 2));
} catch {
  // State file may not exist if aborted before first write
}
