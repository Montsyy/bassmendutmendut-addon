import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type * as TrackMatcherModule from "./track-matcher";
import type { MatchableArtist, MatchableTrack } from "./track-matcher";

const require = createRequire(import.meta.url);
const {
  normalizeTrackQuery,
  scoreTrackCandidate,
  resolveBestTidalTrack,
} = require("./track-matcher.ts") as typeof TrackMatcherModule;

test("normalizeTrackQuery: Scenario 1 - ロールプレイングライフ -Role-Playing Life by Luov", () => {
  const q = normalizeTrackQuery({
    title: "ロールプレイングライフ -Role-Playing Life",
    artist: "Luov",
    duration: 215,
  });

  assert.equal(q.rawCleanTitle, "ロールプレイングライフ -Role-Playing Life");
  assert.equal(q.cjkTitle, "ロールプレイングライフ");
  assert.equal(q.cjkTitleNoSymbols, "ロールプレイングライフ");
  assert.equal(q.latinTitle, "Role-Playing Life");
  assert.equal(q.hasCjk, true);
  assert.equal(q.primaryArtist, "Luov");
  assert.deepEqual(q.secondaryArtists, []);
  assert.equal(q.duration, 215);
});

test("normalizeTrackQuery: Scenario 2 - 影響力∞アイドル-Idol with Limitless Influence(feat.HaKoniwalily) by MARUMOCHI from HoneyWorks", () => {
  const q = normalizeTrackQuery({
    title: "影響力∞アイドル-Idol with Limitless Influence(feat.HaKoniwalily)",
    artist: "MARUMOCHI from HoneyWorks",
  });

  assert.equal(q.rawCleanTitle, "影響力∞アイドル-Idol with Limitless Influence");
  assert.equal(q.cjkTitle, "影響力∞アイドル");
  assert.equal(q.cjkTitleNoSymbols, "影響力 アイドル");
  assert.equal(q.latinTitle, "Idol with Limitless Influence");
  assert.equal(q.hasCjk, true);
  assert.equal(q.primaryArtist, "MARUMOCHI");
  assert.deepEqual(q.secondaryArtists, ["HoneyWorks"]);
});

test("normalizeTrackQuery: NFKC normalization, YouTube Music noise stripping, and complex artist splitting", () => {
  const q = normalizeTrackQuery({
    title: "　夜に駆ける（Into The Night）［Official Music Video］(prod. Ayase) (Lyrics)",
    artist: "YOASOBI feat. Ikura & Ayase x Mili, Aimer / Sawano",
  });

  assert.equal(q.rawCleanTitle, "夜に駆ける(Into The Night)");
  assert.equal(q.cjkTitle, "夜に駆ける");
  assert.equal(q.latinTitle, "Into The Night");
  assert.equal(q.hasCjk, true);
  assert.equal(q.primaryArtist, "YOASOBI");
  assert.deepEqual(q.secondaryArtists, ["Ikura", "Ayase", "Mili", "Aimer", "Sawano"]);

  const latinOnly = normalizeTrackQuery({
    title: "Blinding Lights [Official Audio]",
    artist: "The Weeknd",
  });
  assert.equal(latinOnly.hasCjk, false);
  assert.equal(latinOnly.cjkTitle, "");
  assert.equal(latinOnly.latinTitle, "Blinding Lights");
});

test("scoreTrackCandidate: duration bands, >10s disqualification, negative filter -50, and quality tie-breaker", () => {
  const query = normalizeTrackQuery({
    title: "夜に駆ける",
    artist: "YOASOBI",
    duration: 260,
  });

  const exactVocal: MatchableTrack = {
    id: "1",
    title: "夜に駆ける",
    artist: "YOASOBI",
    duration: 261,
    audioQuality: { tier: "LOSSLESS" },
  };
  const hiResVocal: MatchableTrack = {
    id: "2",
    title: "夜に駆ける",
    artist: "YOASOBI",
    duration: 262,
    audioQuality: { tier: "HI_RES_LOSSLESS" },
  };
  const midDuration: MatchableTrack = {
    id: "3",
    title: "夜に駆ける",
    artist: "YOASOBI",
    duration: 264,
    audioQuality: { tier: "HIGH" },
  };
  const disqualifiedDuration: MatchableTrack = {
    id: "4",
    title: "夜に駆ける",
    artist: "YOASOBI",
    duration: 275,
    audioQuality: { tier: "HI_RES_LOSSLESS" },
  };
  const karaokeVariant: MatchableTrack = {
    id: "5",
    title: "夜に駆ける (Karaoke)",
    artist: "YOASOBI",
    duration: 260,
    audioQuality: { tier: "LOSSLESS" },
  };
  const instrumentalVariant: MatchableTrack = {
    id: "6",
    title: "夜に駆ける - Instrumental",
    artist: "YOASOBI",
    duration: 260,
    audioQuality: { tier: "LOSSLESS" },
  };

  assert.equal(scoreTrackCandidate(exactVocal, query), 100);
  assert.equal(scoreTrackCandidate(hiResVocal, query), 100);
  assert.equal(scoreTrackCandidate(midDuration, query), 85);
  assert.equal(scoreTrackCandidate(disqualifiedDuration, query), 0);

  const karaokeScore = scoreTrackCandidate(karaokeVariant, query);
  const instrumentalScore = scoreTrackCandidate(instrumentalVariant, query);
  assert.ok(karaokeScore <= 50, `Expected karaoke penalty, got ${karaokeScore}`);
  assert.ok(
    instrumentalScore <= 50,
    `Expected instrumental penalty, got ${instrumentalScore}`,
  );

  // If user explicitly asked for Instrumental, do NOT apply -50 penalty
  const instQuery = normalizeTrackQuery({
    title: "夜に駆ける (Instrumental)",
    artist: "YOASOBI",
    duration: 260,
  });
  assert.ok(scoreTrackCandidate(instrumentalVariant, instQuery) >= 85);
});

test("resolveBestTidalTrack: Scenario 1 - Luov short-circuits with high score", async () => {
  const searchedQueries: string[] = [];
  const result = await resolveBestTidalTrack(
    {
      title: "ロールプレイングライフ -Role-Playing Life",
      artist: "Luov",
      duration: 210,
    },
    {
      searchTracks: async (q) => {
        searchedQueries.push(q);
        if (q.includes("ロールプレイングライフ")) {
          return [
            {
              id: "luov-1",
              title: "ロールプレイングライフ",
              artist: "Luov",
              duration: 211,
              audioQuality: { tier: "LOSSLESS" },
            },
          ];
        }
        return [];
      },
    },
  );

  assert.equal(result.track?.id, "luov-1");
  assert.ok(result.score >= 80);
  assert.equal(result.matchedTier, "tier1_raw_primary");
  assert.equal(searchedQueries.length, 1);
});

test("resolveBestTidalTrack: Scenario 2 - MARUMOCHI from HoneyWorks resolves via Tier 3 fallback", async () => {
  const searchedQueries: string[] = [];
  const result = await resolveBestTidalTrack(
    {
      title: "影響力∞アイドル-Idol with Limitless Influence(feat.HaKoniwalily)",
      artist: "MARUMOCHI from HoneyWorks",
      duration: 230,
    },
    {
      searchTracks: async (q) => {
        searchedQueries.push(q);
        // Simulate Tidal only indexing under HoneyWorks or without symbols
        if (q === "影響力 アイドル") {
          return [
            {
              id: "hw-1",
              title: "影響力∞アイドル",
              artist: "HoneyWorks",
              artists: ["HoneyWorks", "MARUMOCHI"],
              duration: 231,
              audioQuality: { tier: "HI_RES_LOSSLESS" },
            },
          ];
        }
        return [];
      },
    },
  );

  assert.equal(result.track?.id, "hw-1");
  assert.ok(result.score >= 80);
  assert.equal(result.matchedTier, "tier3_cjk_fallback");
  assert.ok(searchedQueries.includes("影響力∞アイドル HoneyWorks"));
  assert.ok(searchedQueries.includes("影響力 アイドル"));
});

test("resolveBestTidalTrack: Scenario 3a - YOASOBI Tier 0 ISRC short-circuits immediately", async () => {
  let trackSearchCalled = false;
  const result = await resolveBestTidalTrack(
    {
      title: "アイドル",
      artist: "YOASOBI",
      duration: 213,
      isrc: "JPXX02300123",
    },
    {
      lookupByIsrc: async (isrc) => [
        {
          id: "yoasobi-isrc",
          title: "アイドル",
          artist: "YOASOBI",
          duration: 213,
          isrc,
          audioQuality: { tier: "HI_RES_LOSSLESS" },
        },
      ],
      searchTracks: async () => {
        trackSearchCalled = true;
        return [];
      },
    },
  );

  assert.equal(result.track?.id, "yoasobi-isrc");
  assert.equal(result.matchedTier, "tier0_isrc");
  assert.ok(result.score >= 80);
  assert.equal(trackSearchCalled, false);
});

test("resolveBestTidalTrack: Scenario 3b - YOASOBI Tier 4 Latin/Romaji fallback & -50 penalty on Instrumental/Karaoke", async () => {
  const result = await resolveBestTidalTrack(
    {
      title: "夜に駆ける / Racing into the Night",
      artist: "YOASOBI",
      duration: 261,
    },
    {
      searchTracks: async (q) => {
        if (q === "Racing into the Night YOASOBI") {
          return [
            {
              id: "yoasobi-inst",
              title: "Racing into the Night (Instrumental)",
              artist: "YOASOBI",
              duration: 261,
              audioQuality: { tier: "HI_RES_LOSSLESS" },
            },
            {
              id: "yoasobi-karaoke",
              title: "Racing into the Night - Karaoke",
              artist: "YOASOBI",
              duration: 261,
              audioQuality: { tier: "LOSSLESS" },
            },
            {
              id: "yoasobi-vocal",
              title: "Racing into the Night",
              artist: "YOASOBI",
              duration: 260,
              audioQuality: { tier: "LOSSLESS" },
            },
          ];
        }
        return [];
      },
    },
  );

  assert.equal(result.track?.id, "yoasobi-vocal");
  assert.equal(result.matchedTier, "tier4_latin_primary");
  assert.ok(result.score >= 80);
});

test("resolveBestTidalTrack: Scenario 3c - YOASOBI Tier 5 Artist Catalog + <=2s duration match & quality tie-breaker", async () => {
  const artists: MatchableArtist[] = [{ id: "artist-yoasobi", name: "YOASOBI" }];

  const result = await resolveBestTidalTrack(
    {
      title: "群青",
      artist: "YOASOBI",
      duration: 248,
    },
    {
      searchTracks: async () => [],
      searchArtists: async () => artists,
      getArtistTracks: async (artistId) => {
        assert.equal(artistId, "artist-yoasobi");
        return [
          {
            id: "wrong-duration",
            title: "群青",
            artist: "YOASOBI",
            duration: 265,
            audioQuality: { tier: "HI_RES_LOSSLESS" },
          },
          {
            id: "gunjou-high",
            title: "群青",
            artist: "YOASOBI",
            duration: 248,
            audioQuality: { tier: "HIGH" },
          },
          {
            id: "gunjou-hires",
            title: "群青",
            artist: "YOASOBI",
            duration: 249,
            audioQuality: { tier: "HI_RES_LOSSLESS" },
          },
        ];
      },
    },
  );

  assert.equal(result.track?.id, "gunjou-hires");
  assert.equal(result.matchedTier, "tier5_artist_catalog");
  assert.ok(result.score >= 80);
});

test("resolveBestTidalTrack: respects per-request AbortSignal timeout and total cascade budget", async () => {
  let abortedCount = 0;
  const result = await resolveBestTidalTrack(
    {
      title: "夜に駆ける",
      artist: "YOASOBI",
      duration: 260,
    },
    {
      searchTracks: (_q, signal) =>
        new Promise<MatchableTrack[]>((resolve) => {
          signal.addEventListener("abort", () => {
            abortedCount++;
            resolve([]);
          });
        }),
    },
    {
      totalBudgetMs: 120,
      perRequestTimeoutMs: 50,
    },
  );

  assert.equal(result.track, null);
  assert.equal(result.score, 0);
  assert.equal(result.matchedTier, null);
  assert.ok(abortedCount >= 1);
  assert.ok(result.latencyMs < 1000);
});
