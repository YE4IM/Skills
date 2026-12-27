import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractCidFromInput,
  isAdClip,
  isCanonical,
  isPageOnTargetCid,
  isVideoItem,
  parseTargetName,
  resolveCollision,
} from "../scripts/parse_lib.mjs";

describe("parseTargetName", () => {
  const cases = [
    // Original verified corpus
    ["4k2.com@prtd-033.mp4", { status: "rename", target: "PRTD-033.mp4" }],
    ["avfan10.com@ATID-518-C-LTX.mp4", { status: "rename", target: "ATID-518-C-LTX.mp4" }],
    ["miab-464.mp4", { status: "rename", target: "MIAB-464.mp4" }],
    ["\\ACZD-241.mp4", { status: "rename", target: "ACZD-241.mp4" }],
    ["IBW-992Z.mp4", { status: "skip" }],
    ["080925-001-CARIB.mp4", { status: "skip" }],
    ["062826_01-10MU.mp4", { status: "skip" }],
    ["T38-062.mp4", { status: "clean", target: "T38-062.mp4" }],
    ["MVSD-442_uncensored.mp4", { status: "rename", target: "MVSD-442-U.mp4" }],
    ["DLDSS-515-uncensored-nyap2p.com.mp4", { status: "rename", target: "DLDSS-515-U.mp4" }],
    ["550ENE-007(LTX).mp4", { status: "rename", target: "550ENE-007-LTX.mp4" }],
    ["MISM-460_restored_LTX_wm.mp4", { status: "rename", target: "MISM-460-LTX.mp4" }],
    ["4k688.com@FC2-PPV-4984549.mp4", { status: "rename", target: "FC2-PPV-4984549.mp4" }],
    ["avfan07.com@MISM-220ltx.mp4", { status: "rename", target: "MISM-220-LTX.mp4" }],
    ["MIAB-082.mp4", { status: "clean", target: "MIAB-082.mp4" }],
    ["MIAB-082-1.mp4", { status: "clean", target: "MIAB-082-1.mp4" }],
    ["ATID-459-U-LTX-WM.mp4", { status: "rename", target: "ATID-459-U-LTX.mp4" }],
    ["390JAC-086西田カリナ_restored.mp4", { status: "rename", target: "390JAC-086.mp4" }],
    [
      "avfan06.com@DFE-021(2dfe00021)[Waap]三穴責め続け中出し漬け小西まりえ_LAXrestored.mp4",
      { status: "rename", target: "DFE-021.mp4" },
    ],
    ["SSIS-001-UC.mkv", { status: "clean", target: "SSIS-001-UC.mkv" }],
    ["ssis_001_uc_4k.MP4", { status: "rename", target: "SSIS-001-UC.mp4" }],
    ["★★★有趣秀场表演小视频-XUU63.COM.mp4", { status: "skip" }],

    // Embedded domain stripping without '@'
    ["[hhd800.com]PRTD-033.mp4", { status: "rename", target: "PRTD-033.mp4" }],
    ["hhd800.com-PRTD-033.mp4", { status: "rename", target: "PRTD-033.mp4" }],
    ["av666.tv_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["www.jav101.net.MIAB-082.mp4", { status: "rename", target: "MIAB-082.mp4" }],
    ["www.jav101.net.MIAB-082.cn.mp4", { status: "rename", target: "MIAB-082.mp4" }],
    ["MIAB-082.4k2.com.mp4", { status: "rename", target: "MIAB-082.mp4" }],
    ["489155.com_MIAB-082.mp4", { status: "rename", target: "MIAB-082.mp4" }],
    ["MIAB-082.com.mp4", { status: "rename", target: "MIAB-082.mp4" }],
    ["★★★有趣秀场表演小视频-XUU630.COM.mp4", { status: "skip" }],
    ["SSIS-001.cn.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001.jp.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001.tv.mp4", { status: "rename", target: "SSIS-001.mp4" }],

    // T28 / T38 dirty filenames
    ["4k2.com@t38-062.mp4", { status: "rename", target: "T38-062.mp4" }],
    ["t38-062.mp4", { status: "rename", target: "T38-062.mp4" }],
    ["4k2.com@t28-625-C.mp4", { status: "rename", target: "T28-625-C.mp4" }],

    // Canonical flag ordering & deduplication
    ["SSIS-001-LTX-C.mp4", { status: "rename", target: "SSIS-001-C-LTX.mp4" }],
    ["SSIS-001-C-C.mp4", { status: "rename", target: "SSIS-001-C.mp4" }],
    ["SSIS-001-UC-C.mp4", { status: "rename", target: "SSIS-001-UC.mp4" }],
    ["SSIS-001-U-C.mp4", { status: "rename", target: "SSIS-001-C-U.mp4" }],
    ["SSIS-001-C-U-LTX.mp4", { status: "clean", target: "SSIS-001-C-U-LTX.mp4" }],

    // CJK-adjacent flags & apostrophe safety
    ["SSIS-001-C中文.mp4", { status: "rename", target: "SSIS-001-C.mp4" }],
    ["SSIS-001【C】标题.mp4", { status: "rename", target: "SSIS-001-C.mp4" }],
    ["MISM-220ltx中文.mp4", { status: "rename", target: "MISM-220-LTX.mp4" }],
    ["SSIS-001_c'est_la_vie.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["MIAB-082C.mp4", { status: "rename", target: "MIAB-082-C.mp4" }],
    ["MIAB-082UC.mp4", { status: "rename", target: "MIAB-082-UC.mp4" }],

    // Date-format codes with trailing suffixes, stripped prefixes, & FC2 boundary
    ["080925-001-CARIB-1080p.mp4", { status: "skip", reasonMatch: /date-format/ }],
    ["062826_01_10MU_FHD.mp4", { status: "skip", reasonMatch: /date-format/ }],
    ["[4k2.com]080925-001-CARIB.mp4", { status: "skip", reasonMatch: /date-format/ }],
    ["HD1080P_080925-001-CARIB.mp4", { status: "skip", reasonMatch: /date-format/ }],
    ["4k2.com_080925-001-heyzo1234.mp4", { status: "skip", reasonMatch: /date-format/ }],
    ["SSIS-001_080925-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["FC2-PPV-123456789.mp4", { status: "skip" }],
    ["fc2_ppv_1234567.mkv", { status: "rename", target: "FC2-PPV-1234567.mkv" }],

    // Explicit www./http(s):// hyphenated domains & trailing @site / @tag / @flags
    ["www.av-123.com_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["https://jav-666-tv.com/SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001@4k2.com.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["4k2.com@SSIS-001@hhd800.com.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["4k2.com@489155.com.mp4", { status: "skip" }],
    ["SSIS-001@1080p.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["4k2.com@SSIS-001@4k.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001@www.4k2.com_ad.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["jav123@SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001-C@1080p.mp4", { status: "rename", target: "SSIS-001-C.mp4" }],
    ["SSIS-001@1080p-C.mp4", { status: "rename", target: "SSIS-001-C.mp4" }],
    ["SSIS-001@UC.mp4", { status: "rename", target: "SSIS-001-UC.mp4" }],
    ["SSIS-001@LTX.mp4", { status: "rename", target: "SSIS-001-LTX.mp4" }],
    ["SSIS-001@uncensored.mp4", { status: "rename", target: "SSIS-001-U.mp4" }],
    ["4k2.com@SSIS-001-C@LTX.mp4", { status: "rename", target: "SSIS-001-C-LTX.mp4" }],
    ["FC2-PPV-1234567@1080p-C.mp4", { status: "rename", target: "FC2-PPV-1234567-C.mp4" }],
    ["SSIS-001@4k2.com_C.mp4", { status: "rename", target: "SSIS-001-C.mp4" }],
    ["SSIS-001@c.com.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["c@SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001@z.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001@HD1080P.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SSIS-001@WEB1080.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["4k2.com@080925-001-CARIB@1080p.mp4", { status: "skip", reasonMatch: /date-format/ }],
    ["jav123@080925-001-CARIB.mp4", { status: "skip", reasonMatch: /date-format/ }],
    ["4k2.com@IBW-992Z@4k.mp4", { status: "skip", reasonMatch: /special code suffix/ }],
    ["jav123@IBW-992Z.mp4", { status: "skip", reasonMatch: /special code suffix/ }],
    ["4k2.com@1080p@4k.mp4", { status: "skip" }],

    // Video resolution / source / codec tags preceding codes
    ["HD1080P_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["FHD1080P_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["HEVC1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["HD1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["FHD1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["UHD2160_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["AVC1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["WEB1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["WEB-1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["BD1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["BD-1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SD480_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["HDR1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["RAW1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["QHD1440_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["WEBDL1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["WEB-DL_1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["WEB.DL_1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["WEB.RIP_1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["BDRIP1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["BRRIP1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["BluRay_1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["BluRay-1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["BLU-RAY_1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["HDTV1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["HDTV_720_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["SDR1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["10BIT_1080p_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["60FPS_1080_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["HD1080p60_SSIS-001.mp4", { status: "rename", target: "SSIS-001.mp4" }],
    ["HD1080P.mp4", { status: "skip" }],
    ["WEB1080.mp4", { status: "skip" }],
    ["BD1080p.mp4", { status: "skip" }],
    ["SD480.mp4", { status: "skip" }],
    ["HDR1080.mp4", { status: "skip" }],
    ["RAW1080.mp4", { status: "skip" }],
    ["QHD1440.mp4", { status: "skip" }],
    ["BluRay-1080p.mp4", { status: "skip" }],
    // Real studio codes sharing prefixes with media tags must stay intact
    ["SDDE-480.mp4", { status: "clean", target: "SDDE-480.mp4" }],
    ["4k2.com@SDDE-480.mp4", { status: "rename", target: "SDDE-480.mp4" }],
    ["4k2.com@SDMU-720.mp4", { status: "rename", target: "SDMU-720.mp4" }],
    ["4k2.com@DVDMS-480.mp4", { status: "rename", target: "DVDMS-480.mp4" }],
    ["RAW-001.mp4", { status: "clean", target: "RAW-001.mp4" }],

    // Canonical stems with uppercase extensions (must preserve -N suffixes)
    ["SSIS-001.MP4", { status: "rename", target: "SSIS-001.mp4" }],
    ["MIAB-082-1.MP4", { status: "rename", target: "MIAB-082-1.mp4" }],
    ["SSIS-001-C-1.MP4", { status: "rename", target: "SSIS-001-C-1.mp4" }],
    ["FC2-PPV-4984549-1.MKV", { status: "rename", target: "FC2-PPV-4984549-1.mkv" }],

    // Invalid / non-video inputs
    ["", { status: "skip" }],
    ["no_extension_file", { status: "skip" }],
    ["SSIS-001.txt", { status: "skip" }],
    [".mp4", { status: "skip" }],
  ];

  for (const [input, expected] of cases) {
    it(`parses "${input}" -> ${expected.status}${expected.target ? ` (${expected.target})` : ""}`, () => {
      const actual = parseTargetName(input);
      assert.equal(actual.status, expected.status, `${input}: got ${JSON.stringify(actual)}`);
      if (expected.target) {
        assert.equal(actual.target, expected.target, `${input}: got ${JSON.stringify(actual)}`);
      }
      if (expected.reasonMatch) {
        assert.match(actual.reason || "", expected.reasonMatch, `${input}: got ${JSON.stringify(actual)}`);
      }
    });
  }
});

describe("isCanonical", () => {
  it("accepts valid canonical names and rejects out-of-order flags or non-video extensions", () => {
    assert.equal(isCanonical("SSIS-001.mp4"), true);
    assert.equal(isCanonical("SSIS-001-C-LTX-1.mkv"), true);
    assert.equal(isCanonical("FC2-PPV-4984549-UC.mp4"), true);
    assert.equal(isCanonical("T38-062.mp4"), true);

    assert.equal(isCanonical("SSIS-001-LTX-C.mp4"), false);
    assert.equal(isCanonical("SSIS-001-C-C.mp4"), false);
    assert.equal(isCanonical("SSIS-001-UC-C.mp4"), false);
    assert.equal(isCanonical("SSIS-001.txt"), false);
    assert.equal(isCanonical("SSIS-001.MP4"), false);
    assert.equal(isCanonical(""), false);
  });
});

describe("isVideoItem", () => {
  it("distinguishes files from directories and checks ico or extension", () => {
    assert.equal(isVideoItem({ fid: "1", n: "a.mp4", ico: "mp4" }), true);
    assert.equal(isVideoItem({ fid: "1", n: "a.MKV", ico: "" }), true);
    assert.equal(isVideoItem({ fid: "1", n: "a.jpg", ico: "jpg" }), false);
    assert.equal(isVideoItem({ cid: "2", n: "MIAB-082.mp4" }), false);
    assert.equal(isVideoItem(null), false);
  });
});

describe("resolveCollision", () => {
  it("appends incremental numeric suffixes case-insensitively", () => {
    const existing = new Set(["miab-082.mp4", "miab-082-1.mp4", "atid-518-c.mp4"]);
    assert.equal(resolveCollision("MIAB-082.mp4", existing), "MIAB-082-2.mp4");
    assert.equal(resolveCollision("ATID-518-C.mp4", existing), "ATID-518-C-1.mp4");
    assert.equal(resolveCollision("PRTD-033.mp4", existing), "PRTD-033.mp4");
  });
});

describe("isAdClip", () => {
  it("filters small, short, and 0-byte clips while keeping valid or unknown-duration large videos", () => {
    assert.equal(isAdClip({ s: 20 * 1024 * 1024, play_long: 120 }), true);
    assert.equal(isAdClip({ s: 200 * 1024 * 1024, play_long: 30 }), true);
    assert.equal(isAdClip({ s: 0, play_long: 0 }), true);
    assert.equal(isAdClip({ s: 200 * 1024 * 1024, play_long: 3600 }), false);
    assert.equal(isAdClip({ s: 200 * 1024 * 1024, play_long: 0 }), false);
    assert.equal(
      isAdClip({ s: 40 * 1024 * 1024, play_long: 3600 }, { minSizeMB: 30, minDurationSec: 60 }),
      false,
    );
    assert.equal(
      isAdClip({ s: 10 * 1024 * 1024, play_long: 10 }, { minSizeMB: 0, minDurationSec: 0 }),
      false,
    );
  });
});

describe("extractCidFromInput", () => {
  it("extracts CIDs from numeric strings, query params, and hash URLs", () => {
    assert.equal(extractCidFromInput("3075552680999911256"), "3075552680999911256");
    assert.equal(extractCidFromInput("  3075552680999911256  "), "3075552680999911256");
    assert.equal(
      extractCidFromInput("https://115.com/storage/allfiles?cid=3075552680999911256&mode=wangpan"),
      "3075552680999911256",
    );
    assert.equal(
      extractCidFromInput("https://115.com/?ct=file&ac=userfile#cid=3075552680999911256&offset=0"),
      "3075552680999911256",
    );
    assert.throws(() => extractCidFromInput("https://115.com/storage/allfiles?mode=wangpan"));
    assert.throws(() => extractCidFromInput("https://example.com/?cid=12345"));
    assert.throws(() => extractCidFromInput(""));
    assert.throws(() => extractCidFromInput("abc123"));
  });
});

describe("isPageOnTargetCid", () => {
  it("matches exact 115.com CIDs and rejects prefix CIDs or login URLs", () => {
    assert.equal(
      isPageOnTargetCid("https://115.com/storage/allfiles?cid=12345&mode=wangpan", "12345"),
      true,
    );
    assert.equal(
      isPageOnTargetCid("https://115.com/storage/allfiles?cid=123456789&mode=wangpan", "12345"),
      false,
    );
    assert.equal(
      isPageOnTargetCid(
        "https://passport.115.com/?goto=https%3A%2F%2F115.com%2Fstorage%2Fallfiles%3Fcid%3D12345",
        "12345",
      ),
      false,
    );
    assert.equal(isPageOnTargetCid("about:blank", "12345"), false);
  });
});
