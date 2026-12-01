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
  formatStreamDescription,
  normalizeQualityTier,
  resolveStream,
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

describe("normalizeQualityTier", () => {
  it("maps max/auto/lossless/high/low across all 4 cascade tiers", () => {
    assert.equal(normalizeQualityTier(undefined), "HI_RES_LOSSLESS");
    assert.equal(normalizeQualityTier("max"), "HI_RES_LOSSLESS");
    assert.equal(normalizeQualityTier("auto"), "HI_RES_LOSSLESS");
    assert.equal(normalizeQualityTier("lossless"), "LOSSLESS");
    assert.equal(normalizeQualityTier("cd"), "LOSSLESS");
    assert.equal(normalizeQualityTier("high"), "HIGH");
    assert.equal(normalizeQualityTier("320"), "HIGH");
    assert.equal(normalizeQualityTier("low"), "LOW");
    assert.equal(normalizeQualityTier("96"), "LOW");
  });
});

describe("formatStreamDescription", () => {
  it("formats primary Tidal Direct and failover upstream descriptions", () => {
    assert.equal(
      formatStreamDescription({
        source: "primary",
        codec: "flac",
        bitDepth: 24,
        sampleRate: 192000,
        audioQuality: "HI_RES_LOSSLESS",
      }),
      "Primary: Tidal Direct | FLAC 24-bit/192kHz"
    );

    assert.equal(
      formatStreamDescription({
        source: "primary",
        codec: "flac",
        bitDepth: 16,
        sampleRate: 44100,
        audioQuality: "LOSSLESS",
      }),
      "Primary: Tidal Direct | FLAC 16-bit/44.1kHz"
    );

    assert.equal(
      formatStreamDescription({
        source: "primary",
        codec: "aac",
        audioQuality: "HIGH",
      }),
      "Primary: Tidal Direct | AAC"
    );

    assert.equal(
      formatStreamDescription({
        source: "failover",
        upstreamLabel: "Radha (Tidal)",
        codec: "flac",
        bitDepth: 16,
        sampleRate: 44100,
      }),
      "Failover: Radha (Tidal) | FLAC 16-bit/44.1kHz"
    );
  });
});

describe("resolveStream best-available cascade & AAC acceptance", () => {
  it("cascades HI_RES_LOSSLESS -> LOSSLESS -> HIGH -> LOW and accepts AAC/M4A", async () => {
    process.env.TIDAL_ACCOUNTS = JSON.stringify([
      {
        id: "acc1",
        clientId: "cid_test_1",
        clientSecret: "csec_test_1",
        refreshToken: "rtok_test_1",
        countryCode: "ID",
      },
    ]);

    const requestedQualities: string[] = [];
    const btsManifest = Buffer.from(
      JSON.stringify({
        mimeType: "audio/mp4",
        codecs: "mp4a.40.2",
        urls: ["https://sp-ad-cf.audio.tidal.com/mediatracks/test.m4a"],
      }),
      "utf8"
    ).toString("base64");

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "auth.tidal.com") {
        return new Response(
          JSON.stringify({ access_token: "tok_test_1", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.pathname.includes("/playbackinfopostpaywall")) {
        const q = url.searchParams.get("audioquality") ?? "";
        requestedQualities.push(q);
        if (q === "HI_RES_LOSSLESS" || q === "LOSSLESS") {
          return new Response(JSON.stringify({ userMessage: "Not available" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (q === "HIGH") {
          return new Response(
            JSON.stringify({
              trackId: 777,
              audioQuality: "HIGH",
              audioMode: "STEREO",
              manifestMimeType: "application/vnd.tidal.bts",
              manifest: btsManifest,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const stream = await resolveStream({
      id: "777",
      baseUrl: "https://bassnyamendutmendut.vercel.app",
      quality: "HI_RES_LOSSLESS",
    });

    assert.deepEqual(requestedQualities, [
      "HI_RES_LOSSLESS",
      "LOSSLESS",
      "HIGH",
    ]);
    assert.equal(stream.codec, "aac");
    assert.equal(stream.container, "m4a");
    assert.equal(stream.description, "Primary: Tidal Direct | AAC");
    assert.equal(stream.url, "https://sp-ad-cf.audio.tidal.com/mediatracks/test.m4a");
  });

  it("triggers failover to UPSTREAM_ADDONS when primary Tidal cascade fails", async () => {
    process.env.TIDAL_ACCOUNTS = JSON.stringify([
      {
        id: "acc1",
        clientId: "cid_test_1",
        clientSecret: "csec_test_1",
        refreshToken: "rtok_test_1",
        countryCode: "ID",
      },
    ]);
    process.env.UPSTREAM_ADDONS = JSON.stringify([
      {
        id: "u1",
        label: "Backup Addon",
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
      if (url.includes("api.tidal.com")) {
        return new Response("Not Found", { status: 404 });
      }
      if (url.startsWith("https://backup.example/a/tok/tidal/stream/888")) {
        return new Response(
          JSON.stringify({
            url: "https://cdn.backup.example/888.flac",
            format: "flac",
            codec: "flac",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    let primaryFailed = false;
    try {
      await resolveStream({
        id: "888",
        baseUrl: "https://bassnyamendutmendut.vercel.app",
        quality: "HI_RES_LOSSLESS",
      });
    } catch {
      primaryFailed = true;
    }
    assert.equal(primaryFailed, true);

    const failover = await resolveFromUpstreams<{
      url: string;
      format: string;
      codec: string;
    }>({
      kind: "stream",
      routePath: "/stream/888",
    });

    assert.equal(failover?.upstreamLabel, "Backup Addon");
    assert.equal(failover?.data.url, "https://cdn.backup.example/888.flac");
    assert.equal(
      formatStreamDescription({
        source: "failover",
        upstreamLabel: failover?.upstreamLabel,
        codec: failover?.data.codec ?? "flac",
      }),
      "Failover: Backup Addon | FLAC 16-bit/44.1kHz"
    );
  });
});
