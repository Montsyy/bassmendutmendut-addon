import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, describe, it } from "node:test";

const require = createRequire(import.meta.url);
const {
  buildUpstreamUrl,
  discoverUpstreams,
  extractAndNormalizeAddonUrls,
  extractSafePathLabel,
  getSanitizedUpstreamSummary,
  isLosslessStreamPayload,
  resolveFromUpstreams,
  testConfiguredUpstreams,
} = require("./upstream-manager.ts") as typeof import("./upstream-manager");

const originalFetch = globalThis.fetch;
const originalUpstreamEnv = process.env.UPSTREAM_ADDONS;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalUpstreamEnv === undefined) {
    delete process.env.UPSTREAM_ADDONS;
  } else {
    process.env.UPSTREAM_ADDONS = originalUpstreamEnv;
  }
  const g = globalThis as unknown as {
    __mendutUpstreamBreaker?: Map<string, unknown>;
    __mendutUpstreamSummaryCache?: unknown;
    __mendutUpstreamSummaryInFlight?: unknown;
  };
  g.__mendutUpstreamBreaker?.clear();
  delete g.__mendutUpstreamSummaryCache;
  delete g.__mendutUpstreamSummaryInFlight;
});

describe("extractAndNormalizeAddonUrls", () => {
  it("extracts, normalizes, and deduplicates messy URLs preserving order", () => {
    const raw = `
      1. https://radha.example/a/ov4zYin_FYSzjVu6z42vP4KQ/tidal/manifest.json?foo=1#bar,
      - https://radha.example/a/ov4zYin_FYSzjVu6z42vP4KQ/tidal///
      2) http://music.local:8080/66ff097863dedb7ccd8401d5ffe616f3/music/MANIFEST.JSON;
      Check this one: (https://addon.example/k/skStKaKHKPm5EAgzTEUNqBr/),
      and root https://root.example/
    `;

    const urls = extractAndNormalizeAddonUrls(raw);
    assert.deepEqual(urls, [
      "https://radha.example/a/ov4zYin_FYSzjVu6z42vP4KQ/tidal",
      "http://music.local:8080/66ff097863dedb7ccd8401d5ffe616f3/music",
      "https://addon.example/k/skStKaKHKPm5EAgzTEUNqBr",
      "https://root.example",
    ]);
  });

  it("extracts and normalizes all 7 real-world URL patterns from a single numbered list block", async () => {
    const numberedBlock = `
      1. https://radha-50047163825.development.catalystappsail.in/a/ov4zYin_FYSzjVu6z42vP4KQ/tidal/manifest.json
      2. https://radha-50047163825.development.catalystappsail.in/a/ov4zYin_FYSzjVu6z42vP4KQ/qobuz/manifest.json
      3. https://radha-50047163825.development.catalystappsail.in/a/ov4zYin_FYSzjVu6z42vP4KQ/deezer/manifest.json
      4. https://bitchord.confih.tech/
      5. https://stream.pencarimovie.com/66ff097863dedb7ccd8401d5ffe616f3/music
      6. https://bitchord.jepa.my.id/k/skStKaKHKPm5EAgzTEUNqBr
      7. https://bitchord-hires-addon.de.deplexo.com/
    `;

    const extracted = extractAndNormalizeAddonUrls(numberedBlock);
    assert.deepEqual(extracted, [
      "https://radha-50047163825.development.catalystappsail.in/a/ov4zYin_FYSzjVu6z42vP4KQ/tidal",
      "https://radha-50047163825.development.catalystappsail.in/a/ov4zYin_FYSzjVu6z42vP4KQ/qobuz",
      "https://radha-50047163825.development.catalystappsail.in/a/ov4zYin_FYSzjVu6z42vP4KQ/deezer",
      "https://bitchord.confih.tech",
      "https://stream.pencarimovie.com/66ff097863dedb7ccd8401d5ffe616f3/music",
      "https://bitchord.jepa.my.id/k/skStKaKHKPm5EAgzTEUNqBr",
      "https://bitchord-hires-addon.de.deplexo.com",
    ]);

    for (const url of extracted) {
      assert.ok(!url.endsWith("/"), `Expected no trailing slash in ${url}`);
      assert.ok(!url.toLowerCase().endsWith("/manifest.json"), `Expected no /manifest.json in ${url}`);
    }

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ name: "Addon", version: "1.0.0" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;

    const { discovered, totalExtracted } = await discoverUpstreams(numberedBlock);
    assert.equal(totalExtracted, 7);
    assert.equal(discovered.length, 7);

    const sensitiveTokens = [
      "ov4zYin_FYSzjVu6z42vP4KQ",
      "66ff097863dedb7ccd8401d5ffe616f3",
      "skStKaKHKPm5EAgzTEUNqBr",
    ];

    for (const item of discovered) {
      assert.ok(!item.baseUrl.endsWith("/"));
      assert.ok(!item.baseUrl.toLowerCase().endsWith("/manifest.json"));
      for (const token of sensitiveTokens) {
        assert.ok(
          !item.label.includes(token),
          `Token ${token} leaked into label "${item.label}"`
        );
      }
    }
  });
});

describe("buildUpstreamUrl", () => {
  it("joins baseUrl and routePath without double slashes", () => {
    assert.equal(
      buildUpstreamUrl("https://radha.example/a/token/tidal///", "///stream/123?quality=LOSSLESS"),
      "https://radha.example/a/token/tidal/stream/123?quality=LOSSLESS"
    );
    assert.equal(
      buildUpstreamUrl("https://root.example/", "/manifest.json"),
      "https://root.example/manifest.json"
    );
  });
});

describe("safe label generation & discoverUpstreams", () => {
  it("never leaks tokens/hashes in labels and disambiguates generic manifest names", async () => {
    assert.equal(
      extractSafePathLabel("https://radha.example/a/ov4zYin_FYSzjVu6z42vP4KQ/tidal"),
      "Tidal"
    );
    assert.equal(
      extractSafePathLabel("https://addon.example/k/skStKaKHKPm5EAgzTEUNqBr"),
      null
    );

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/tidal/manifest.json")) {
        return new Response(JSON.stringify({ name: "Radha", version: "1.2.0" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/music/manifest.json")) {
        return new Response(JSON.stringify({ name: "Radha", version: "1.2.0" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const raw = `
      https://radha.example/a/ov4zYin_FYSzjVu6z42vP4KQ/tidal/manifest.json
      https://radha.example/66ff097863dedb7ccd8401d5ffe616f3/music/manifest.json
      https://addon.example/k/skStKaKHKPm5EAgzTEUNqBr/manifest.json
    `;

    const { discovered, totalExtracted } = await discoverUpstreams(raw);
    assert.equal(totalExtracted, 3);
    assert.equal(discovered.length, 3);

    assert.equal(discovered[0].label, "Radha (Tidal)");
    assert.equal(discovered[0].status, "healthy");
    assert.equal(discovered[0].version, "1.2.0");

    assert.equal(discovered[1].label, "Radha (Music)");
    assert.equal(discovered[1].status, "healthy");

    assert.equal(discovered[2].label, "Fallback #1");
    assert.equal(discovered[2].status, "unreachable");

    for (const item of discovered) {
      assert.ok(!item.label.includes("ov4zYin_FYSzjVu6z42vP4KQ"));
      assert.ok(!item.label.includes("66ff097863dedb7ccd8401d5ffe616f3"));
      assert.ok(!item.label.includes("skStKaKHKPm5EAgzTEUNqBr"));
    }
  });
});

describe("resolveFromUpstreams", () => {
  it("fails over in priority order and skips non-search upstreams for search", async () => {
    process.env.UPSTREAM_ADDONS = JSON.stringify([
      {
        id: "u1",
        label: "Primary Fallback",
        baseUrl: "https://u1.example/a/tok1/tidal",
        enabled: true,
        supportsSearch: false,
        priority: 1,
      },
      {
        id: "u2",
        label: "Secondary Fallback",
        baseUrl: "https://u2.example/a/tok2/qobuz",
        enabled: true,
        supportsSearch: true,
        priority: 2,
      },
    ]);

    const calledUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.startsWith("https://u1.example")) {
        return new Response("upstream error", { status: 502 });
      }
      if (url.includes("/stream/")) {
        return new Response(
          JSON.stringify({ url: "https://cdn.example/track.flac", format: "flac" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ tracks: [{ id: "1", title: "Test" }] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const streamRes = await resolveFromUpstreams<{ url: string }>({
      kind: "stream",
      routePath: "/stream/999",
    });
    assert.equal(streamRes?.upstreamId, "u2");
    assert.equal(streamRes?.data.url, "https://cdn.example/track.flac");
    assert.deepEqual(calledUrls, [
      "https://u1.example/a/tok1/tidal/stream/999",
      "https://u2.example/a/tok2/qobuz/stream/999",
    ]);

    calledUrls.length = 0;
    const searchRes = await resolveFromUpstreams<{ tracks: unknown[] }>({
      kind: "search",
      routePath: "/search?q=test",
    });
    assert.equal(searchRes?.upstreamId, "u2");
    assert.deepEqual(calledUrls, [
      "https://u2.example/a/tok2/qobuz/search?q=test",
    ]);
  });
});

describe("testConfiguredUpstreams & getSanitizedUpstreamSummary", () => {
  it("probes healthy and unreachable upstreams, resets open circuit breaker when healthy, and exposes zero URLs/tokens in summary", async () => {
    const upstreams = [
      {
        id: "u1",
        label: "Healthy Upstream",
        baseUrl: "https://healthy.example/a/secret_tok_1/tidal",
        enabled: true,
        supportsSearch: true,
        priority: 1,
      },
      {
        id: "u2",
        label: "Down Upstream",
        baseUrl: "https://down.example/a/secret_tok_2/qobuz",
        enabled: true,
        supportsSearch: false,
        priority: 2,
      },
      {
        id: "u3",
        label: "Disabled Upstream",
        baseUrl: "https://disabled.example/a/secret_tok_3/deezer",
        enabled: false,
        supportsSearch: false,
        priority: 3,
      },
    ];
    process.env.UPSTREAM_ADDONS = JSON.stringify(upstreams);

    const g = globalThis as unknown as {
      __mendutUpstreamBreaker?: Map<string, { failures: number; openUntil: number }>;
    };
    g.__mendutUpstreamBreaker = new Map([
      [
        "https://healthy.example/a/secret_tok_1/tidal",
        { failures: 3, openUntil: Date.now() + 60_000 },
      ],
    ]);

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://healthy.example")) {
        if (url.includes("/manifest.json")) {
          return new Response(JSON.stringify({ name: "Healthy", version: "2.0.0" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/search")) {
          return new Response(JSON.stringify({ tracks: [{ id: "1" }] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      }
      return new Response("Bad Gateway", { status: 502 });
    }) as typeof fetch;

    const results = await testConfiguredUpstreams(upstreams.slice(0, 2), {
      testSearch: true,
    });
    assert.equal(results.length, 2);
    assert.equal(results[0].status, "healthy");
    assert.equal(results[0].version, "2.0.0");
    assert.equal(results[0].searchOk, true);
    assert.equal(results[0].circuitOpen, false);

    assert.equal(results[1].status, "unreachable");

    const summary = await getSanitizedUpstreamSummary({ forceRefresh: true });
    assert.equal(summary.total, 3);
    assert.equal(summary.enabled, 2);
    assert.equal(summary.healthy, 1);
    assert.equal(summary.unreachable, 1);
    assert.ok(typeof summary.lastCheckedAt === "string");

    const serialized = JSON.stringify(summary);
    assert.ok(!serialized.includes("healthy.example"));
    assert.ok(!serialized.includes("down.example"));
    assert.ok(!serialized.includes("secret_tok_1"));
    assert.ok(!serialized.includes("secret_tok_2"));
  });
});

describe("preferLossless failover when max downgrades to AAC", () => {
  it("skips AAC upstreams and selects the first lossless FLAC upstream when preferLossless is true", async () => {
    process.env.UPSTREAM_ADDONS = JSON.stringify([
      {
        id: "u-aac",
        label: "AAC Only",
        baseUrl: "https://aac.example",
        enabled: true,
        supportsSearch: false,
        priority: 1,
      },
      {
        id: "u-flac",
        label: "Qobuz FLAC",
        baseUrl: "https://flac.example",
        enabled: true,
        supportsSearch: false,
        priority: 2,
      },
    ]);

    assert.equal(isLosslessStreamPayload({ codec: "aac", container: "m4a" }), false);
    assert.equal(isLosslessStreamPayload({ codec: "flac", container: "flac" }), true);

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://aac.example")) {
        return new Response(
          JSON.stringify({ url: "https://cdn.example/track.m4a", codec: "aac", container: "m4a" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          url: "https://cdn.example/track.flac",
          codec: "flac",
          container: "flac",
          bitDepth: 24,
          sampleRate: 96000,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const result = await resolveFromUpstreams<{ url: string; codec: string }>({
      kind: "stream",
      routePath: "/stream/123?quality=max",
      preferLossless: true,
    });
    assert.equal(result?.upstreamId, "u-flac");
    assert.equal(result?.data.codec, "flac");
  });

  it("returns null when preferLossless is true and no upstream provides lossless (preserving Tidal AAC)", async () => {
    process.env.UPSTREAM_ADDONS = JSON.stringify([
      {
        id: "u-aac",
        label: "AAC Only",
        baseUrl: "https://aac.example",
        enabled: true,
        supportsSearch: false,
        priority: 1,
      },
    ]);

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ url: "https://cdn.example/track.m4a", codec: "aac", container: "m4a" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    const result = await resolveFromUpstreams({
      kind: "stream",
      routePath: "/stream/123?quality=max",
      preferLossless: true,
    });
    assert.equal(result, null);
  });
});
