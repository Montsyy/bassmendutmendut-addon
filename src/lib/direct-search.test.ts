import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { afterEach, describe, it } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        // fall through
      }
    }
    return nextResolve(specifier, context);
  },
});

const require = createRequire(import.meta.url);
const {
  buildDirectSearchQuery,
  pickBestDirectCandidate,
  searchTracks,
} = require("./tidal-client.ts") as typeof import("./tidal-client");
const { resolveFromUpstreams } =
  require("./upstream-manager.ts") as typeof import("./upstream-manager");

const originalFetch = globalThis.fetch;
const originalAccountsEnv = process.env.TIDAL_ACCOUNTS;
const originalUpstreamEnv = process.env.UPSTREAM_ADDONS;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalAccountsEnv === undefined) {
    delete process.env.TIDAL_ACCOUNTS;
  } else {
    process.env.TIDAL_ACCOUNTS = originalAccountsEnv;
  }
  if (originalUpstreamEnv === undefined) {
    delete process.env.UPSTREAM_ADDONS;
  } else {
    process.env.UPSTREAM_ADDONS = originalUpstreamEnv;
  }
  const g = globalThis as unknown as {
    __mendutTidalPool?: { accounts: unknown[] };
    __mendutUpstreamBreaker?: Map<string, unknown>;
  };
  delete g.__mendutTidalPool;
  g.__mendutUpstreamBreaker?.clear();
});

describe("buildDirectSearchQuery", () => {
  it("preserves -, &, (feat. ...), and standard symbols while collapsing extra whitespace", () => {
    assert.equal(
      buildDirectSearchQuery({
        query: "  Biri-Biri   &   Friends  (feat.  Guest)  ",
      }),
      "Biri-Biri & Friends (feat. Guest)"
    );

    assert.equal(
      buildDirectSearchQuery({
        title: "  R&B - Slow Jam (feat. Artist B)  ",
        artist: "  Artist A & The Band  ",
      }),
      "R&B - Slow Jam (feat. Artist B) Artist A & The Band"
    );
  });
});

describe("pickBestDirectCandidate", () => {
  it("prioritizes ISRC and closest duration without disqualifying or dropping results", () => {
    const candidates = [
      { id: "1", title: "Track A", duration: 300, isrc: "USRC10000001" },
      { id: "2", title: "Track B", duration: 205, isrc: "USRC10000002" },
      { id: "3", title: "Track C", duration: 200, isrc: "USRC10000003" },
      { id: "4", title: "Track D", duration: 400, isrc: "USRC10000004" },
    ];

    const byDuration = pickBestDirectCandidate(candidates, { durationSec: 201 });
    assert.equal(byDuration.length, 4);
    assert.deepEqual(
      byDuration.map((t) => t.id),
      ["3", "2", "1", "4"]
    );

    const byIsrc = pickBestDirectCandidate(candidates, {
      isrc: "usrc10000004",
      durationSec: 201,
    });
    assert.equal(byIsrc.length, 4);
    assert.equal(byIsrc[0].id, "4");
  });
});

describe("searchTracks direct Tidal search & upstream failover", () => {
  it("passes free-text queries directly to Tidal without score filtering or blocking results", async () => {
    process.env.TIDAL_ACCOUNTS = JSON.stringify([
      {
        id: "acc1",
        clientId: "cid_test_1",
        clientSecret: "csec_test_1",
        refreshToken: "rtok_test_1",
        countryCode: "US",
      },
    ]);

    const seenQueries: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "auth.tidal.com") {
        return new Response(
          JSON.stringify({ access_token: "tok_test_1", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.pathname === "/v1/search/tracks") {
        seenQueries.push(url.searchParams.get("query") ?? "");
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 101,
                title: "Biri-Biri (Live)",
                duration: 210,
                audioQuality: "HIGH",
                artist: { name: "YOASOBI" },
                artists: [{ name: "YOASOBI" }],
                album: { id: 10, title: "Single" },
              },
              {
                id: 102,
                title: "Different Title",
                duration: 180,
                audioQuality: "LOW",
                artist: { name: "Other" },
                artists: [{ name: "Other" }],
                album: { id: 11, title: "Other Album" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const results = await searchTracks({
      query: "  Biri-Biri & Friends (feat. Guest)  ",
      limit: 10,
    });

    assert.deepEqual(seenQueries, ["Biri-Biri & Friends (feat. Guest)"]);
    assert.equal(results.length, 2);
    assert.deepEqual(
      results.map((r) => r.id),
      ["101", "102"]
    );
  });

  it("triggers UPSTREAM_ADDONS failover cleanly when Tidal returns empty", async () => {
    process.env.TIDAL_ACCOUNTS = JSON.stringify([
      {
        id: "acc1",
        clientId: "cid_test_1",
        clientSecret: "csec_test_1",
        refreshToken: "rtok_test_1",
        countryCode: "US",
      },
    ]);
    process.env.UPSTREAM_ADDONS = JSON.stringify([
      {
        id: "u1",
        label: "Backup Search",
        baseUrl: "https://backup.example/a/tok/tidal",
        enabled: true,
        supportsSearch: true,
        priority: 1,
      },
    ]);

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("auth.tidal.com")) {
        return new Response(
          JSON.stringify({ access_token: "tok_test_1", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("api.tidal.com/v1/search/tracks")) {
        return new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("https://backup.example/a/tok/tidal/search")) {
        return new Response(
          JSON.stringify({
            tracks: [{ id: "ext-1", title: "Fallback Track", artist: "Artist" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const tidalResults = await searchTracks({ query: "Rare Track" });
    assert.equal(tidalResults.length, 0);

    const failover = await resolveFromUpstreams<{ tracks: Array<{ id: string }> }>({
      kind: "search",
      routePath: "/search?q=Rare%20Track",
    });
    assert.equal(failover?.upstreamLabel, "Backup Search");
    assert.equal(failover?.data.tracks[0]?.id, "ext-1");
  });
});
