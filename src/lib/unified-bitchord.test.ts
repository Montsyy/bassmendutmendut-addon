import test from "node:test";
import assert from "node:assert/strict";
import type * as UnifiedBitChordModule from "./unified-bitchord";

const unified = (await import(
  new URL("./unified-bitchord.ts", import.meta.url).href
)) as typeof UnifiedBitChordModule;

test("encodeUnifiedTrackId and parseUnifiedTrackId round-trip Tidal, NetEase, and Archive IDs", () => {
  assert.equal(unified.encodeUnifiedTrackId("tidal", "123456"), "123456");
  assert.equal(unified.encodeUnifiedTrackId("netease", "998877"), "netease:998877");
  assert.equal(unified.encodeUnifiedTrackId("netease", "netease:998877"), "netease:998877");
  assert.equal(
    unified.encodeUnifiedTrackId("archive", "gd1977-05-08"),
    "archive:gd1977-05-08"
  );

  assert.deepEqual(unified.parseUnifiedTrackId("123456"), {
    source: "tidal",
    id: "123456",
  });
  assert.deepEqual(unified.parseUnifiedTrackId("tidal:123456"), {
    source: "tidal",
    id: "123456",
  });
  assert.deepEqual(unified.parseUnifiedTrackId("netease:998877"), {
    source: "netease",
    id: "998877",
  });
  assert.deepEqual(unified.parseUnifiedTrackId("netease%3A998877"), {
    source: "netease",
    id: "998877",
  });
  assert.deepEqual(unified.parseUnifiedTrackId("archive:gd1977-05-08"), {
    source: "archive",
    id: "gd1977-05-08",
  });
  assert.deepEqual(unified.parseUnifiedTrackId("archive%3Agd1977-05-08"), {
    source: "archive",
    id: "gd1977-05-08",
  });
});

test("mergeUnifiedSearchTracks interleaves all 3 sources with source prefixes and deduplicates", () => {
  const merged = unified.mergeUnifiedSearchTracks({
    tidal: {
      status: "fulfilled",
      value: [{ id: "101" }, { id: "102" }],
    },
    netease: {
      status: "fulfilled",
      value: [{ id: "201" }, { id: "201" }, { id: "202" }],
    },
    archive: {
      status: "fulfilled",
      value: [{ id: "item-a" }, { id: "item-b" }],
    },
    limit: 5,
  });

  assert.deepEqual(
    merged.map((t) => t.id),
    ["101", "netease:201", "archive:item-a", "102", "archive:item-b"]
  );
});

test("mergeUnifiedSearchTracks prioritizes HI_RES_LOSSLESS and LOSSLESS ahead of lossy tiers", () => {
  const merged = unified.mergeUnifiedSearchTracks({
    tidal: {
      status: "fulfilled",
      value: [
        { id: "lossy-1", audioQuality: "HIGH" },
        { id: "hires-1", audioQuality: "HI_RES_LOSSLESS" },
      ],
    },
    netease: {
      status: "fulfilled",
      value: [{ id: "ne-lossless", audioQuality: "LOSSLESS" }],
    },
    archive: {
      status: "fulfilled",
      value: [{ id: "ia-lossy", audioQuality: "HIGH" }],
    },
    limit: 10,
  });

  assert.deepEqual(
    merged.map((t) => t.id),
    ["hires-1", "netease:ne-lossless", "lossy-1", "archive:ia-lossy"]
  );
});

test("raceWithLatencyBudget rejects fast with status 504 when upstream exceeds budget", async () => {
  await assert.rejects(
    () =>
      unified.raceWithLatencyBudget(
        new Promise((resolve) => setTimeout(() => resolve("late"), 200)),
        20,
        "Timed out fast"
      ),
    (err: Error & { status?: number; code?: string }) =>
      err.status === 504 && err.code === "upstream_timeout"
  );
});

test("mergeUnifiedSearchTracks isolates failures so healthy sources still return results", () => {
  const merged = unified.mergeUnifiedSearchTracks({
    tidal: {
      status: "rejected",
      reason: new Error("Tidal pool offline"),
    },
    netease: {
      status: "fulfilled",
      value: [{ id: "333" }],
    },
    archive: {
      status: "fulfilled",
      value: [{ id: "pub-audio-1" }],
    },
    limit: 10,
  });

  assert.deepEqual(
    merged.map((t) => t.id),
    ["netease:333", "archive:pub-audio-1"]
  );
});

test("mergeUnifiedSearchTracks rethrows when all 3 sources reject", () => {
  assert.throws(
    () =>
      unified.mergeUnifiedSearchTracks({
        tidal: { status: "rejected", reason: new Error("all down") },
        netease: { status: "rejected", reason: new Error("netease down") },
        archive: { status: "rejected", reason: new Error("archive down") },
        limit: 10,
      }),
    /all down/
  );
});
