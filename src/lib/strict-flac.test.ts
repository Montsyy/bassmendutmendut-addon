import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !specifier.endsWith(".ts") &&
      !specifier.endsWith(".js")
    ) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        // Fall through to default resolution
      }
    }
    return nextResolve(specifier, context);
  },
});

const require = createRequire(import.meta.url);
const {
  isStrictFlacStream,
  normalizeQualityTier,
  resolveStream,
  searchTracks,
  validateStrictFlacStream,
} = require("./tidal-client.ts") as typeof import("./tidal-client");
const { TidalPoolError } = require("./tidal-pool.ts") as typeof import("./tidal-pool");

function b64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

function resetPoolGlobals(): void {
  const g = globalThis as unknown as {
    __mendutTidalPool?: unknown;
  };
  delete g.__mendutTidalPool;
}

const originalFetch = globalThis.fetch;
const originalTidalAccounts = process.env.TIDAL_ACCOUNTS;
const originalConsoleWarn = console.warn;

afterEach(() => {
  globalThis.fetch = originalFetch;
  console.warn = originalConsoleWarn;
  if (originalTidalAccounts === undefined) {
    delete process.env.TIDAL_ACCOUNTS;
  } else {
    process.env.TIDAL_ACCOUNTS = originalTidalAccounts;
  }
  resetPoolGlobals();
});

describe("isStrictFlacStream", () => {
  it("passes valid BTS audio/flac stream", () => {
    const manifest = b64(
      JSON.stringify({
        mimeType: "audio/flac",
        codecs: "flac",
        encryptionType: "NONE",
        urls: ["https://sp-ad-cf.audio.tidal.com/track.flac"],
      })
    );

    assert.equal(
      isStrictFlacStream({
        audioQuality: "LOSSLESS",
        manifestMimeType: "application/vnd.tidal.bts",
        manifest,
      }),
      true
    );
  });

  it("passes valid MPEG-DASH stream with codecs=\"flac\"", () => {
    const mpd = `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011">
  <Period>
    <AdaptationSet mimeType="audio/mp4" contentType="audio">
      <Representation id="0" codecs="flac" audioSamplingRate="96000">
        <SegmentTemplate initialization="https://cdn.tidal.com/init.mp4" media="https://cdn.tidal.com/$Number$.m4s"/>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>`;

    assert.equal(
      isStrictFlacStream({
        audioQuality: "HI_RES_LOSSLESS",
        manifestMimeType: "application/dash+xml",
        manifest: b64(mpd),
      }),
      true
    );
  });

  it("rejects silent downgrade where audioQuality is LOSSLESS but BTS manifest is mp4a.40.2 / audio/mp4", () => {
    const manifest = b64(
      JSON.stringify({
        mimeType: "audio/mp4",
        codecs: "mp4a.40.2",
        encryptionType: "NONE",
        urls: ["https://sp-ad-cf.audio.tidal.com/track.m4a"],
      })
    );

    const result = validateStrictFlacStream({
      audioQuality: "LOSSLESS",
      manifestMimeType: "application/vnd.tidal.bts",
      manifest,
    });

    assert.equal(result.valid, false);
    assert.equal(
      isStrictFlacStream({
        audioQuality: "LOSSLESS",
        manifestMimeType: "application/vnd.tidal.bts",
        manifest,
      }),
      false
    );
  });

  it("rejects MPEG-DASH manifest containing only mp4a.* or ec-3", () => {
    const aacMpd = `<MPD><Period><AdaptationSet><Representation codecs="mp4a.40.2" audioSamplingRate="44100"/></AdaptationSet></Period></MPD>`;
    const atmosMpd = `<MPD><Period><AdaptationSet><Representation codecs="ec-3" audioSamplingRate="48000"/></AdaptationSet></Period></MPD>`;

    assert.equal(
      isStrictFlacStream({
        audioQuality: "LOSSLESS",
        manifestMimeType: "application/dash+xml",
        manifest: b64(aacMpd),
      }),
      false
    );
    assert.equal(
      isStrictFlacStream({
        audioQuality: "LOSSLESS",
        manifestMimeType: "application/dash+xml",
        manifest: b64(atmosMpd),
      }),
      false
    );
  });

  it("rejects HIGH or LOW audioQuality even if manifest claims flac", () => {
    const manifest = b64(
      JSON.stringify({
        mimeType: "audio/flac",
        codecs: "flac",
        encryptionType: "NONE",
        urls: ["https://sp-ad-cf.audio.tidal.com/track.flac"],
      })
    );

    assert.equal(
      isStrictFlacStream({
        audioQuality: "HIGH",
        manifestMimeType: "application/vnd.tidal.bts",
        manifest,
      }),
      false
    );
    assert.equal(
      isStrictFlacStream({
        audioQuality: "LOW",
        manifestMimeType: "application/vnd.tidal.bts",
        manifest,
      }),
      false
    );
  });
});

describe("normalizeQualityTier", () => {
  it("locks quality tiers strictly to HI_RES_LOSSLESS and LOSSLESS", () => {
    assert.equal(normalizeQualityTier("max"), "HI_RES_LOSSLESS");
    assert.equal(normalizeQualityTier("HI_RES_LOSSLESS"), "HI_RES_LOSSLESS");
    assert.equal(normalizeQualityTier("lossless"), "LOSSLESS");
    assert.equal(normalizeQualityTier("HIGH"), "LOSSLESS");
    assert.equal(normalizeQualityTier("high"), "LOSSLESS");
    assert.equal(normalizeQualityTier("LOW"), "LOSSLESS");
    assert.equal(normalizeQualityTier("low"), "LOSSLESS");
    assert.equal(normalizeQualityTier("320"), "LOSSLESS");
    assert.equal(normalizeQualityTier("96"), "LOSSLESS");
  });
});

describe("resolveStream strict FLAC gatekeeper", () => {
  it("HIGH/LOW requests clamp to LOSSLESS, never request HIGH/LOW, and never return AAC", async () => {
    resetPoolGlobals();
    process.env.TIDAL_ACCOUNTS = JSON.stringify([
      {
        id: "acc-1",
        clientId: "cid-1",
        clientSecret: "sec-1",
        refreshToken: "ref-1",
        countryCode: "US",
      },
      {
        id: "acc-2",
        clientId: "cid-2",
        clientSecret: "sec-2",
        refreshToken: "ref-2",
        countryCode: "GB",
      },
    ]);

    const requestedUrls: string[] = [];
    const loggedEvents: Array<Record<string, unknown>> = [];
    console.warn = (msg?: unknown) => {
      if (typeof msg === "string") {
        try {
          loggedEvents.push(JSON.parse(msg) as Record<string, unknown>);
        } catch {
          // ignore
        }
      }
    };

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("auth.tidal.com/v1/oauth2/token")) {
        return new Response(
          JSON.stringify({ access_token: "tok", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      requestedUrls.push(url);
      // Simulate Tidal silent downgrade to AAC even when LOSSLESS was requested
      return new Response(
        JSON.stringify({
          trackId: 12345,
          audioQuality: "LOSSLESS",
          audioMode: "STEREO",
          manifestMimeType: "application/vnd.tidal.bts",
          manifest: b64(
            JSON.stringify({
              mimeType: "audio/mp4",
              codecs: "mp4a.40.2",
              encryptionType: "NONE",
              urls: ["https://cdn.tidal.com/lossy.m4a"],
            })
          ),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    for (const q of ["HIGH", "LOW"]) {
      const beforeCount = requestedUrls.length;
      await assert.rejects(
        () =>
          resolveStream({
            id: "12345",
            baseUrl: "https://example.vercel.app",
            quality: q,
          }),
        (err: unknown) => {
          assert.ok(err instanceof TidalPoolError);
          assert.equal(err.status, 404);
          assert.equal(err.code, "not_found");
          return true;
        }
      );
      assert.equal(
        requestedUrls.length - beforeCount,
        1,
        `Expected exactly 1 upstream attempt (no account failover) for quality=${q}`
      );
    }

    // Must request audioquality=LOSSLESS (never HIGH or LOW)
    assert.equal(requestedUrls.length, 2);
    for (const u of requestedUrls) {
      assert.ok(u.includes("audioquality=LOSSLESS"), `Expected LOSSLESS in ${u}`);
      assert.ok(!u.includes("audioquality=HIGH"));
      assert.ok(!u.includes("audioquality=LOW"));
    }

    assert.ok(
      loggedEvents.some((e) => e.event === "tidal_rejected_non_flac"),
      "Expected structured tidal_rejected_non_flac log"
    );
  });

  it("falls back strictly HI_RES_LOSSLESS -> LOSSLESS on 404 and fails over on 403", async () => {
    resetPoolGlobals();
    process.env.TIDAL_ACCOUNTS = JSON.stringify([
      {
        id: "acc-1",
        clientId: "cid-1",
        clientSecret: "sec-1",
        refreshToken: "ref-1",
        countryCode: "US",
      },
      {
        id: "acc-2",
        clientId: "cid-2",
        clientSecret: "sec-2",
        refreshToken: "ref-2",
        countryCode: "JP",
      },
    ]);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("auth.tidal.com/v1/oauth2/token")) {
        return new Response(
          JSON.stringify({ access_token: "tok", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      // First account US returns 403 geo-block -> must failover to JP
      if (url.includes("countryCode=US")) {
        return new Response(JSON.stringify({ userMessage: "Forbidden" }), {
          status: 403,
        });
      }
      // JP account returns 404 on HI_RES_LOSSLESS, then valid FLAC on LOSSLESS
      if (url.includes("audioquality=HI_RES_LOSSLESS")) {
        return new Response(JSON.stringify({ status: 404 }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          trackId: 999,
          audioQuality: "LOSSLESS",
          audioMode: "STEREO",
          bitDepth: 16,
          sampleRate: 44100,
          manifestMimeType: "application/vnd.tidal.bts",
          manifest: b64(
            JSON.stringify({
              mimeType: "audio/flac",
              codecs: "flac",
              encryptionType: "NONE",
              urls: ["https://cdn.tidal.com/999.flac"],
            })
          ),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const stream = await resolveStream({
      id: "999",
      baseUrl: "https://example.vercel.app",
      quality: "max",
      atmos: "auto",
    });

    assert.equal(stream.codec, "flac");
    assert.equal(stream.container, "flac");
    assert.equal(stream.url, "https://cdn.tidal.com/999.flac");
    assert.equal(stream.isAtmos, false);
  });

  it("searchTracks disqualifies non-FLAC tracks in strict mode but keeps them for Admin UI", async () => {
    resetPoolGlobals();
    process.env.TIDAL_ACCOUNTS = JSON.stringify([
      {
        id: "acc-1",
        clientId: "cid-1",
        clientSecret: "sec-1",
        refreshToken: "ref-1",
        countryCode: "US",
      },
    ]);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("auth.tidal.com/v1/oauth2/token")) {
        return new Response(
          JSON.stringify({ access_token: "tok", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 1,
              title: "Test Song",
              duration: 200,
              audioQuality: "HIGH",
              audioModes: ["STEREO"],
              mediaMetadata: { tags: [] },
              artists: [{ name: "Artist" }],
              album: { id: 10, title: "Lossy Single" },
            },
            {
              id: 2,
              title: "Test Song",
              duration: 200,
              audioQuality: "LOSSLESS",
              audioModes: ["STEREO"],
              mediaMetadata: { tags: ["LOSSLESS"] },
              artists: [{ name: "Artist" }],
              album: { id: 11, title: "FLAC Album" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const strictResults = await searchTracks({
      query: "Test Song Artist",
      title: "Test Song",
      artist: "Artist",
      strictFlacOnly: true,
    });
    assert.deepEqual(
      strictResults.map((t) => t.id),
      ["2"]
    );

    const adminResults = await searchTracks({
      query: "Test Song",
      strictFlacOnly: false,
    });
    assert.deepEqual(
      adminResults.map((t) => ({ id: t.id, isFlac: t.isFlac })),
      [
        { id: "1", isFlac: false },
        { id: "2", isFlac: true },
      ]
    );
  });
});
