import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  DISQUALIFIED_TRACK_SCORE,
  buildSearchQueries,
  extractArtistCandidates,
  extractTitleCandidates,
  isTrackFlacCapable,
  rankSearchMatches,
  scoreTrackForRanking,
} = require("./search-matching.ts") as typeof import("./search-matching");

describe("extractTitleCandidates", () => {
  it("splits bilingual Japanese - English title (Luov case)", () => {
    const res = extractTitleCandidates("ロールプレイングライフ -Role-Playing Life");
    assert.equal(res.primary, "ロールプレイングライフ");
    assert.equal(res.secondary, "Role-Playing Life");
    assert.ok(res.candidates.includes("ロールプレイングライフ"));
    assert.ok(res.candidates.includes("Role-Playing Life"));
  });

  it("extracts feat. and splits unspaced bilingual title (MARUMOCHI case)", () => {
    const res = extractTitleCandidates(
      "影響力∞アイドル-Idol with Limitless Influence(feat.HaKoniwalily)"
    );
    assert.equal(res.primary, "影響力∞アイドル");
    assert.equal(res.secondary, "Idol with Limitless Influence");
    assert.deepEqual(res.featArtists, ["HaKoniwalily"]);
    assert.ok(res.candidates.includes("影響力 アイドル"));
  });

  it("extracts parenthetical English subtitle on Japanese title (YOASOBI case)", () => {
    const res = extractTitleCandidates("夜に駆ける (Into The Night) [Official Music Video]");
    assert.equal(res.primary, "夜に駆ける");
    assert.equal(res.secondary, "Into The Night");
  });

  it("does not split hyphenated English titles like Biri-Biri", () => {
    const res = extractTitleCandidates("Biri-Biri");
    assert.equal(res.primary, "Biri-Biri");
    assert.equal(res.secondary, undefined);
  });
});

describe("extractArtistCandidates", () => {
  it("extracts primary and group from 'X from Y'", () => {
    const res = extractArtistCandidates("MARUMOCHI from HoneyWorks");
    assert.equal(res.primary, "MARUMOCHI");
    assert.ok(res.tokens.includes("MARUMOCHI"));
    assert.ok(res.tokens.includes("HoneyWorks"));
  });
});

describe("buildSearchQueries", () => {
  it("builds multi-stage queries for Luov and MARUMOCHI", () => {
    const luovQueries = buildSearchQueries({
      query: "ロールプレイングライフ -Role-Playing Life Luov",
      title: "ロールプレイングライフ -Role-Playing Life",
      artist: "Luov",
    });
    assert.deepEqual(luovQueries, [
      "ロールプレイングライフ -Role-Playing Life Luov",
      "ロールプレイングライフ Luov",
      "ロールプレイングライフ",
      "Role-Playing Life Luov",
    ]);

    const marumochiQueries = buildSearchQueries({
      query:
        "影響力∞アイドル-Idol with Limitless Influence(feat.HaKoniwalily) MARUMOCHI from HoneyWorks",
      title: "影響力∞アイドル-Idol with Limitless Influence(feat.HaKoniwalily)",
      artist: "MARUMOCHI from HoneyWorks",
    });
    assert.ok(marumochiQueries.includes("影響力∞アイドル MARUMOCHI"));
    assert.ok(marumochiQueries.includes("影響力∞アイドル"));
    assert.ok(marumochiQueries.includes("Idol with Limitless Influence MARUMOCHI"));
  });
});

describe("scoreTrackForRanking", () => {
  it("ranks exact Japanese Tidal track above live/karaoke variants", () => {
    const ctx = {
      title: extractTitleCandidates(
        "影響力∞アイドル-Idol with Limitless Influence(feat.HaKoniwalily)"
      ),
      artist: extractArtistCandidates("MARUMOCHI from HoneyWorks"),
    };

    const exact = scoreTrackForRanking(
      {
        id: "1",
        title: "影響力∞アイドル",
        artist: "MARUMOCHI",
        artists: ["MARUMOCHI", "HaKoniwalily"],
        duration: 210,
      },
      ctx
    );

    const karaoke = scoreTrackForRanking(
      {
        id: "2",
        title: "影響力∞アイドル (Off Vocal)",
        artist: "MARUMOCHI",
        artists: ["MARUMOCHI"],
        duration: 210,
      },
      ctx
    );

    assert.ok(exact >= 180, `Expected high score, got ${exact}`);
    assert.ok(exact > karaoke);
  });

  it("disqualifies non-FLAC Single and selects FLAC Album candidate", () => {
    const ctx = {
      title: extractTitleCandidates("Midnight Signal"),
      artist: extractArtistCandidates("Example Artist"),
      durationSec: 242,
    };

    const nonFlacSingle = {
      id: "100",
      title: "Midnight Signal",
      artist: "Example Artist",
      artists: ["Example Artist"],
      duration: 242,
      audioQuality: "HIGH",
      mediaMetadata: { tags: [] },
      audioModes: ["STEREO"],
    };

    const flacAlbumTrack = {
      id: "101",
      title: "Midnight Signal",
      artist: "Example Artist",
      artists: ["Example Artist"],
      duration: 242,
      audioQuality: "LOSSLESS",
      mediaMetadata: { tags: ["LOSSLESS"] },
      audioModes: ["STEREO"],
    };

    const hiResAlbumTrack = {
      id: "102",
      title: "Midnight Signal",
      artist: "Example Artist",
      artists: ["Example Artist"],
      duration: 242,
      audioQuality: "HI_RES_LOSSLESS",
      mediaMetadata: { tags: ["LOSSLESS", "HIRES_LOSSLESS"] },
      audioModes: ["STEREO"],
    };

    assert.equal(isTrackFlacCapable(nonFlacSingle), false);
    assert.equal(isTrackFlacCapable(flacAlbumTrack), true);
    assert.equal(isTrackFlacCapable(hiResAlbumTrack), true);

    assert.equal(
      scoreTrackForRanking(nonFlacSingle, ctx),
      DISQUALIFIED_TRACK_SCORE
    );
    assert.ok(
      scoreTrackForRanking(hiResAlbumTrack, ctx) >
        scoreTrackForRanking(flacAlbumTrack, ctx)
    );

    const strictRanked = rankSearchMatches(
      [nonFlacSingle, flacAlbumTrack, hiResAlbumTrack],
      ctx,
      { strictFlac: true }
    );
    assert.deepEqual(
      strictRanked.map((t) => t.id),
      ["102", "101"]
    );

    const adminUnfiltered = rankSearchMatches(
      [nonFlacSingle, flacAlbumTrack],
      ctx,
      { strictFlac: false }
    );
    assert.deepEqual(
      adminUnfiltered.map((t) => t.id),
      ["101", "100"]
    );
  });

  it("rejects Atmos-only tracks from FLAC capability", () => {
    assert.equal(
      isTrackFlacCapable({
        audioQuality: "LOW",
        mediaMetadata: { tags: ["DOLBY_ATMOS"] },
        audioModes: ["DOLBY_ATMOS"],
      }),
      false
    );
    assert.equal(
      isTrackFlacCapable({
        audioQuality: "LOSSLESS",
        mediaMetadata: { tags: ["LOSSLESS"] },
        audioModes: ["STEREO", "DOLBY_ATMOS"],
      }),
      true
    );
  });
});
