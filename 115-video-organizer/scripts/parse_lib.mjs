export const VIDEO_EXTS = new Set([
  "mp4",
  "mkv",
  "avi",
  "mov",
  "wmv",
  "flv",
  "ts",
  "m4v",
  "rmvb",
  "webm",
]);

export const DEFAULT_AD_SIZE_MB = 50;
export const DEFAULT_AD_DURATION_SEC = 60;

export const CANONICAL_RE =
  /^(?:\d{1,3}[A-Z]{2,8}|[A-Z]\d{2}|[A-Z]{2,8})-\d{3,5}(?:-(?:UC|C(?:-U)?|U))?(?:-LTX)?(?:-\d+)?\.[a-z0-9]+$/;
export const CANONICAL_FC2_RE =
  /^FC2-PPV-\d{5,8}(?:-(?:UC|C(?:-U)?|U))?(?:-LTX)?(?:-\d+)?\.[a-z0-9]+$/;

const GENERIC_TLDS = new Set([
  "com",
  "net",
  "org",
  "xyz",
  "vip",
  "info",
  "top",
  "club",
  "site",
  "live",
  "online",
  "store",
  "biz",
  "mobi",
  "asia",
  "app",
  "fun",
  "pro",
  "icu",
  "click",
  "link",
  "tech",
  "space",
  "press",
  "host",
  "website",
  "wang",
  "xin",
  "bar",
  "ink",
  "kim",
  "red",
  "win",
  "bid",
  "loan",
  "men",
  "date",
  "work",
]);

const SHORT_TLDS = new Set([
  "tv",
  "cc",
  "me",
  "la",
  "io",
  "cn",
  "tw",
  "jp",
  "co",
  "pw",
  "gg",
  "ws",
  "us",
  "uk",
  "ru",
  "de",
  "su",
]);

const ALL_TLDS = [...GENERIC_TLDS, ...SHORT_TLDS].join("|");

const PRECEDING_CODE_PREFIX_RE =
  /(?:^|[^A-Za-z0-9])(?:\d{1,3}[A-Za-z]{2,8}|[A-Za-z]{2,8}|[A-Za-z]\d{2}|FC2[-_ ]?PPV)[-_ ]$/i;

const EXPLICIT_URL_DOMAIN_RE = new RegExp(
  `(?<=^|[^A-Za-z0-9])(?:https?:\\/\\/|www\\.)[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*?\\.(?:${ALL_TLDS})(?=$|[^A-Za-z0-9])`,
  "gi",
);

const EMBEDDED_DOMAIN_RE = new RegExp(
  `(?<=^|[^A-Za-z0-9])([A-Za-z0-9]+)\\.(${ALL_TLDS})(?=$|[^A-Za-z0-9])`,
  "gi",
);

const MEDIA_TAG_RE =
  /(?<=^|[^A-Za-z0-9])(?:(?:F|U|Q|FULL|ULTRA)?HD(?:TV)?|SD|SDR|BD(?:RIP)?|BRRIP|BLU[-_. ]?RAY|WEB(?:[-_. ]?(?:DL|RIP))?|HDR(?:IP)?|RAW|DVD(?:RIP)?|TVRIP|REMUX|HEVC|AVC|(?:8|10|12)BIT|\d{2,3}FPS)[-_ ]?(?:360|480|540|720|1080|1440|2160|4320)(?:[pi](?:(?:24|25|30|50|60|120)(?:fps)?)?)?(?=$|[^A-Za-z0-9])/gi;

function stripEmbeddedDomains(text) {
  const withoutExplicit = text.replace(EXPLICIT_URL_DOMAIN_RE, " ");
  return withoutExplicit.replace(EMBEDDED_DOMAIN_RE, (full, host, _tld, offset, str) => {
    if (/^\d{3,8}$/.test(host) && PRECEDING_CODE_PREFIX_RE.test(str.slice(0, offset))) {
      return full;
    }
    return " ";
  });
}

function stripMediaTags(text) {
  return text.replace(MEDIA_TAG_RE, " ");
}

function cleanSegment(text) {
  return stripMediaTags(stripEmbeddedDomains(text.replace(/^[\\/\s]+/, "").trim()))
    .replace(/^[\\/\s]+/, "")
    .trim();
}

function parseCleanedSegment(cleaned, filename, ext, trailingFlagText = "") {
  if (!cleaned) return null;

  // Preserve date-format uncensored studio codes (e.g. 080925-001-CARIB, 062826_01-10MU),
  // including when a leading domain or media tag left punctuation before the date code
  if (/^[^A-Za-z0-9]*\d{6}[-_]\d{2,3}(?:$|[^0-9])/.test(cleaned)) {
    return { status: "skip", reason: "date-format code (keep untouched)" };
  }

  // 1) Try FC2-PPV code
  let code = null;
  let rest = "";
  const fc2Match = cleaned.match(/(?:^|[^A-Za-z0-9])(FC2[-_ ]?PPV[-_ ]?(\d{5,8}))(?=$|[^0-9])/i);
  if (fc2Match) {
    code = `FC2-PPV-${fc2Match[2]}`;
    const idx = fc2Match.index + fc2Match[0].length;
    rest = cleaned.slice(idx);
  } else {
    // 2) Try standard code: optional 1-3 leading digits + 2-8 letters + optional separator + 3-5 digits,
    //    or T28/T38-style ([A-Za-z]\d{2}) with mandatory separator + 3-5 digits
    const stdMatch = cleaned.match(
      /(?:^|[^A-Za-z0-9])(?:(\d{1,3}[A-Za-z]{2,8}|[A-Za-z]{2,8})[-_ ]?(\d{3,5})|([A-Za-z]\d{2})[-_ ](\d{3,5}))(?=$|[^0-9])/,
    );
    if (!stdMatch) {
      return null;
    }
    const prefix = (stdMatch[1] || stdMatch[3]).toUpperCase();
    const num = stdMatch[2] || stdMatch[4];
    const endIdx = stdMatch.index + stdMatch[0].length;
    rest = cleaned.slice(endIdx);

    // Preserve special studio codes with trailing single letter (e.g. IBW-992Z)
    if (
      /^[A-Za-z](?:$|[^A-Za-z0-9])/.test(rest) &&
      !/^[cCuU](?:$|[^A-Za-z0-9])/.test(rest)
    ) {
      return {
        status: "skip",
        reason: `special code suffix (${prefix}-${num}${rest[0].toUpperCase()})`,
      };
    }

    code = `${prefix}-${num}`;
  }

  // Extract allowed exception flags: -C, -U (or _uncensored / -UC), -LTX
  // Also inspect cleaned trailing '@' segments so flags like SSIS-001@1080p-C.mp4 are preserved.
  const flagRest = trailingFlagText ? `${rest} ${trailingFlagText}` : rest;
  const hasUC = /(?:^|[^A-Za-z0-9'])uc(?:$|[^A-Za-z0-9'])/i.test(flagRest);
  const hasC = !hasUC && /(?:^|[^A-Za-z0-9'])c(?:$|[^A-Za-z0-9'])/i.test(flagRest);
  const hasU =
    !hasUC &&
    /(?:^|[^A-Za-z0-9'])(?:u|uncensored)(?:$|[^A-Za-z0-9'])/i.test(flagRest);
  const hasLTX =
    /(?:^|[^A-Za-z0-9'])ltx(?:$|[^A-Za-z0-9'])/i.test(flagRest) ||
    /^ltx(?:$|[^A-Za-z0-9'])/i.test(rest);

  const suffixes = [];
  if (hasUC) {
    suffixes.push("UC");
  } else {
    if (hasC) suffixes.push("C");
    if (hasU) suffixes.push("U");
  }
  if (hasLTX) suffixes.push("LTX");

  const stem = suffixes.length > 0 ? `${code}-${suffixes.join("-")}` : code;
  const target = `${stem}.${ext}`;

  if (target === filename) {
    return { status: "clean", target, code };
  }
  return { status: "rename", target, code };
}

export function extractCidFromInput(input) {
  if (!input || typeof input !== "string") {
    throw new Error("CID or 115 URL is required");
  }
  const trimmed = input.trim();
  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (!/(?:^|\.)115\.com$/i.test(url.hostname)) {
      throw new Error("Not a 115.com URL");
    }
    const cid = url.searchParams.get("cid");
    if (cid && /^\d+$/.test(cid)) {
      return cid;
    }
    if (url.hash) {
      const hashBody = url.hash.replace(/^#/, "");
      const hashParams = new URLSearchParams(hashBody.includes("?") ? hashBody.split("?")[1] : hashBody);
      const hashCid = hashParams.get("cid");
      if (hashCid && /^\d+$/.test(hashCid)) {
        return hashCid;
      }
      const hashMatch = hashBody.match(/(?:^|[&/?])cid=(\d+)(?:$|[&/?])/);
      if (hashMatch) {
        return hashMatch[1];
      }
    }
  } catch {
    // Fall through to error
  }
  throw new Error(`Unable to extract numeric cid from input: "${input}"`);
}

export function isPageOnTargetCid(urlStr, targetCid) {
  if (!urlStr || typeof urlStr !== "string" || isLoginUrl(urlStr)) return false;
  try {
    const url = new URL(urlStr);
    if (!/(?:^|\.)115\.com$/i.test(url.hostname)) return false;
    return extractCidFromInput(urlStr) === String(targetCid);
  } catch {
    return false;
  }
}

export function isCanonical(filename) {
  if (!filename || typeof filename !== "string") return false;
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) return false;
  const ext = filename.slice(dot + 1);
  if (!VIDEO_EXTS.has(ext)) return false;
  return CANONICAL_RE.test(filename) || CANONICAL_FC2_RE.test(filename);
}

export function isVideoItem(item) {
  if (!item || !item.fid) return false;
  const ext = (item.ico || "").toLowerCase();
  if (VIDEO_EXTS.has(ext)) return true;
  const name = item.n || "";
  const dot = name.lastIndexOf(".");
  if (dot > 0) {
    return VIDEO_EXTS.has(name.slice(dot + 1).toLowerCase());
  }
  return false;
}

export function isAdClip(
  item,
  { minSizeMB = DEFAULT_AD_SIZE_MB, minDurationSec = DEFAULT_AD_DURATION_SEC } = {},
) {
  const hasSize = item?.s !== undefined && item?.s !== null && item?.s !== "";
  const size = hasSize ? Number(item.s) : NaN;
  const playLong = Number(item?.play_long || 0);
  const minSizeBytes = minSizeMB * 1024 * 1024;
  if (minSizeMB > 0 && Number.isFinite(size) && size >= 0 && size < minSizeBytes) return true;
  if (minDurationSec > 0 && playLong > 0 && playLong < minDurationSec) return true;
  return false;
}

export function parseTargetName(filename) {
  if (!filename || typeof filename !== "string") {
    return { status: "skip", reason: "empty filename" };
  }
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) {
    return { status: "skip", reason: "no extension" };
  }
  const rawBase = filename.slice(0, dot);
  const ext = filename.slice(dot + 1).toLowerCase();
  if (!VIDEO_EXTS.has(ext)) {
    return { status: "skip", reason: `non-video extension .${ext}` };
  }

  // Already canonical stem? Preserve it (only normalize extension case if needed)
  const normalizedCanonical = `${rawBase}.${ext}`;
  if (isCanonical(normalizedCanonical)) {
    if (filename === normalizedCanonical) {
      return { status: "clean", target: filename, code: rawBase };
    }
    return { status: "rename", target: normalizedCanonical, code: rawBase };
  }

  // Strip site prefixes/suffixes around '@' (inspect right-to-left for the rightmost segment
  // matching a code, date-format code, or special suffix), leading slashes/spaces, embedded
  // domain names, and resolution/source/codec tags
  const cleanedSegments = (rawBase.includes("@") ? rawBase.split("@") : [rawBase]).map(
    cleanSegment,
  );
  for (let i = cleanedSegments.length - 1; i >= 0; i--) {
    const trailingFlagText = cleanedSegments
      .slice(i + 1)
      .filter(Boolean)
      .join(" ");
    const parsed = parseCleanedSegment(cleanedSegments[i], filename, ext, trailingFlagText);
    if (parsed) {
      return parsed;
    }
  }
  return { status: "skip", reason: "no recognizable code" };
}

export function resolveCollision(targetName, existingLowerSet) {
  if (!existingLowerSet.has(targetName.toLowerCase())) {
    return targetName;
  }
  const dot = targetName.lastIndexOf(".");
  const stem = dot > 0 ? targetName.slice(0, dot) : targetName;
  const ext = dot > 0 ? targetName.slice(dot) : "";
  let i = 1;
  while (existingLowerSet.has(`${stem}-${i}${ext}`.toLowerCase())) {
    i++;
  }
  return `${stem}-${i}${ext}`;
}

export function sortItemsOldestFirst(items) {
  return [...items].sort((a, b) => {
    const diff = Number(a?.te || a?.tu || 0) - Number(b?.te || b?.tu || 0);
    if (diff !== 0) return diff;
    const idA = String(a?.fid || a?.cid || "");
    const idB = String(b?.fid || b?.cid || "");
    return idA.localeCompare(idB);
  });
}

export function isLoginUrl(url) {
  return /passport\.115\.com|\/login|signin/i.test(url || "");
}

export function isAuthErrorResponse(json) {
  if (!json || json.state) return false;
  const errno = Number(json.errno || json.errNo || json.code || 0);
  const msg = String(json.error || json.error_msg || json.errtype || json.msg || "");
  if (errno === 99 || (errno >= 990000 && errno <= 990099)) return true;
  if (/登录|验证|captcha|security|expired|重新登录/i.test(msg)) return true;
  return false;
}

export function parseJsonResponse(res, context = "115 API") {
  try {
    return JSON.parse(res.body);
  } catch {
    const snippet = String(res?.body || "").slice(0, 200);
    const looksLikeAuth =
      isLoginUrl(res?.url) || /passport\.115\.com|登录|captcha|验证|<html/i.test(snippet);
    const err = new Error(
      looksLikeAuth
        ? `${context} returned non-JSON (likely login/captcha): ${snippet}`
        : `${context} returned invalid JSON (HTTP ${res?.status ?? "unknown"}): ${snippet}`,
    );
    if (looksLikeAuth) {
      err.needsLogin = true;
    }
    throw err;
  }
}

export function buildRootNameMap(items) {
  const map = new Map();
  for (const it of items || []) {
    if (it?.fid) {
      map.set(String(it.fid), String(it.n || "").toLowerCase());
    }
  }
  return map;
}

export function getAvoidSetForRootFile(rootNameMap, selfFid) {
  const avoid = new Set();
  const selfKey = String(selfFid);
  for (const [fid, lowerName] of rootNameMap.entries()) {
    if (fid !== selfKey) {
      avoid.add(lowerName);
    }
  }
  return avoid;
}

export function getAvoidSetForFolderFile(rootNameMap, siblingMapForDir, selfId) {
  const avoid = new Set(rootNameMap.values());
  if (siblingMapForDir) {
    const selfKey = String(selfId);
    for (const [itemId, lowerName] of siblingMapForDir.entries()) {
      if (itemId !== selfKey) {
        avoid.add(lowerName);
      }
    }
  }
  return avoid;
}

export function planFolderActions(
  folderItem,
  { files, ignoredAds = [], siblingNamesByDir = new Map() },
  rootNameMap,
  adOpts = { minSizeMB: DEFAULT_AD_SIZE_MB, minDurationSec: DEFAULT_AD_DURATION_SEC },
) {
  if (!files || files.length === 0) {
    return {
      action: "skip",
      reason:
        ignoredAds.length > 0
          ? `only ad clips (${ignoredAds.length})`
          : `no qualifying videos (>=${adOpts.minSizeMB}MB & >=${adOpts.minDurationSec}s)`,
    };
  }

  const parsedEntries = [];
  for (const f of files) {
    const parsed = parseTargetName(f.n);
    if (parsed.status === "skip") {
      return {
        action: "skip",
        reason: `unparseable video: ${f.relPath || f.n} (${parsed.reason})`,
      };
    }
    const desired = parsed.status === "clean" ? f.n : parsed.target;
    parsedEntries.push({ file: f, desired });
  }

  // Move files already matching their desired name first to reduce unnecessary in-folder rename collisions
  parsedEntries.sort((a, b) => {
    const aExact = a.file.n === a.desired ? 0 : 1;
    const bExact = b.file.n === b.desired ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    return String(a.file.relPath || a.file.n).localeCompare(String(b.file.relPath || b.file.n));
  });

  // Clone maps locally so planning is pure and side-effect free
  const simRoot = new Map(rootNameMap);
  const simSiblings = new Map();
  for (const [dirCid, map] of siblingNamesByDir.entries()) {
    simSiblings.set(String(dirCid), new Map(map));
  }
  // Ensure every file in `files` is represented in simSiblings even if caller omitted siblingNamesByDir
  for (const f of files) {
    const dirKey = String(f.parentCid || folderItem?.cid || "");
    if (!simSiblings.has(dirKey)) {
      simSiblings.set(dirKey, new Map());
    }
    simSiblings.get(dirKey).set(String(f.fid), String(f.n || "").toLowerCase());
  }

  const plans = [];
  for (const entry of parsedEntries) {
    const dirKey = String(entry.file.parentCid || folderItem?.cid || "");
    const dirSiblings = simSiblings.get(dirKey);
    const rootLowerSet = new Set(simRoot.values());
    const needsNoInFolderRename =
      entry.file.n === entry.desired && !rootLowerSet.has(entry.desired.toLowerCase());
    const finalName = needsNoInFolderRename
      ? entry.desired
      : resolveCollision(entry.desired, getAvoidSetForFolderFile(simRoot, dirSiblings, entry.file.fid));
    const collisionRenamed = finalName.toLowerCase() !== entry.desired.toLowerCase();

    if (dirSiblings) {
      dirSiblings.delete(String(entry.file.fid));
    }
    simRoot.set(String(entry.file.fid), finalName.toLowerCase());

    plans.push({
      file: entry.file,
      desired: entry.desired,
      finalName,
      collisionRenamed,
    });
  }

  return { action: "flatten", plans };
}

export function parseBatchResultMarker(output) {
  if (!output || typeof output !== "string") return null;
  const matches = [...output.matchAll(/__BATCH_RESULT__:(\{[^\r\n]+\})/g)];
  if (matches.length === 0) return null;
  return JSON.parse(matches[matches.length - 1][1]);
}

export function summarizeState(state, statePath = null) {
  const executed = Array.isArray(state?.executed) ? state.executed : [];
  const skipped = Array.isArray(state?.skipped) ? state.skipped : [];
  const errors = Array.isArray(state?.errors) ? state.errors : [];

  let foldersFlattened = 0;
  let videosMoved = 0;
  let looseFilesRenamed = 0;
  let adsDiscarded = 0;
  let duplicateRenames = 0;

  for (const rec of executed) {
    if (rec?.type === "DIR") {
      foldersFlattened += 1;
      videosMoved += Number(rec.movedCount || 0);
      adsDiscarded += Number(rec.ignoredAdsCount || 0);
      duplicateRenames += Number(rec.collisionRenames || 0);
    } else if (rec?.type === "FILE") {
      looseFilesRenamed += 1;
      if (rec.collisionRenamed) {
        duplicateRenames += 1;
      }
    }
  }

  return {
    ...(statePath ? { statePath } : {}),
    cid: state?.cid ?? null,
    dryRun: Boolean(state?.dryRun),
    batches: Number(state?.batches || 0),
    initialCounts: state?.initialCounts ?? null,
    lastCounts: state?.lastCounts ?? null,
    executedCount: executed.length,
    foldersFlattened,
    videosMoved,
    looseFilesRenamed,
    adsDiscarded,
    duplicateRenames,
    skippedCount: skipped.length,
    errorsCount: errors.length,
    done: Boolean(state?.done),
  };
}
