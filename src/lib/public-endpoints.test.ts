import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type * as PublicCatalogModule from "./public-catalog";
import type * as PublicRateLimitModule from "./public-rate-limit";
import type { AddonStream, NormalizedTrack } from "../components/types";

const catalog = (await import(
  new URL("./public-catalog.ts", import.meta.url).href
)) as typeof PublicCatalogModule;

const rateLimit = (await import(
  new URL("./public-rate-limit.ts", import.meta.url).href
)) as typeof PublicRateLimitModule;

const REPO_ROOT = path.resolve(
  path.dirname(
    new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
  ),
  "../.."
);

function makeBaseStream(overrides: Partial<AddonStream> = {}): AddonStream {
  return {
    url: "https://sp-ad-cf.audio.tidal.com/mediatracks/sample.flac",
    format: "flac",
    quality: "Lossless | FLAC 16-bit 44.1kHz",
    codec: "flac",
    container: "flac",
    manifest: "none",
    encrypted: false,
    sampleRate: 44100,
    bitDepth: 16,
    bitrate: null,
    isAtmos: false,
    audioMode: "STEREO",
    expiresAt: "2026-12-09T22:00:00.000Z",
    ...overrides,
  };
}

test("toPublicTrack enforces strict allowlist and upgrades NetEase HTTP cover URLs to HTTPS", () => {
  const upstreamTrack = {
    id: "1894094482",
    title: "Night Drive",
    artist: "Mendut Ensemble",
    artists: ["Mendut Ensemble"],
    album: "Midnight Tape",
    albumId: "album-999",
    albumArtist: "Mendut Ensemble",
    trackNumber: 1,
    discNumber: 1,
    releaseDate: "2025-01-01",
    year: 2025,
    duration: 214,
    isrc: "IDZZZ2500001",
    explicit: true,
    audioQuality: {
      tier: "LOSSLESS",
      bitDepth: 16,
      sampleRate: 44100,
      codec: "flac",
      label: "NetEase Non-VIP | FLAC",
    },
    audioModes: ["STEREO"],
    coverArt: {
      sm: "http://p1.music.126.net/abc/160.jpg",
      md: "http://p2.music.126.net/abc/320.jpg",
      lg: "http://p3.music.126.net/abc/640.jpg",
    },
    artworkURL: "http://p2.music.126.net/abc/320.jpg",
    albumArtworkURL: "http://p3.music.126.net/abc/640.jpg",
    format: "flac",
    internalAccountId: "acct-01",
    rawToken: "secret-leak",
  } as NormalizedTrack & { internalAccountId: string; rawToken: string };

  const sanitized = catalog.toPublicTrack(upstreamTrack, "netease");

  assert.deepEqual(sanitized, {
    id: "1894094482",
    title: "Night Drive",
    artist: "Mendut Ensemble",
    album: "Midnight Tape",
    coverUrl: "https://p2.music.126.net/abc/320.jpg",
    duration: 214,
    source: "netease",
    qualityLabel: "NetEase Non-VIP | FLAC",
    explicit: true,
  });

  assert.equal("isrc" in sanitized, false);
  assert.equal("albumId" in sanitized, false);
  assert.equal("internalAccountId" in sanitized, false);
  assert.equal("rawToken" in sanitized, false);

  assert.equal(catalog.sanitizeCoverUrl("javascript:alert(1)"), null);
  assert.equal(catalog.sanitizeCoverUrl("data:image/png;base64,AAA"), null);
  assert.equal(
    catalog.sanitizeCoverUrl("http://p4.music.126.net/cover.jpg?param=320y320"),
    "https://p4.music.126.net/cover.jpg?param=320y320"
  );
});

test("public input validators reject malformed sources, control chars, and invalid track IDs", () => {
  assert.equal(catalog.validatePublicSource("tidal"), "tidal");
  assert.equal(catalog.validatePublicSource("  NETEASE "), "netease");
  assert.equal(catalog.validatePublicSource("archive"), "archive");
  assert.equal(catalog.validatePublicSource("spotify"), null);
  assert.equal(catalog.validatePublicSource(null), null);

  assert.equal(catalog.validatePublicSearchQuery("  daft punk  "), "daft punk");
  assert.equal(catalog.validatePublicSearchQuery("   "), null);
  assert.equal(catalog.validatePublicSearchQuery("a".repeat(121)), null);
  assert.equal(catalog.validatePublicSearchQuery("bad\u0000query"), null);
  assert.equal(catalog.validatePublicSearchQuery("bad\nquery"), null);
  assert.equal(catalog.validatePublicSearchQuery("bad\u007fquery"), null);

  assert.equal(catalog.validatePublicTrackId("tidal", "tidal:123456"), "123456");
  assert.equal(catalog.validatePublicTrackId("tidal", "123456"), "123456");
  assert.equal(catalog.validatePublicTrackId("tidal", "abc123"), null);
  assert.equal(
    catalog.validatePublicTrackId("netease", "netease:998877"),
    "998877"
  );
  assert.equal(catalog.validatePublicTrackId("netease", "998877/../../etc"), null);
  assert.equal(
    catalog.validatePublicTrackId("archive", "archive:gd1977-05-08.flac16"),
    "gd1977-05-08.flac16"
  );
  assert.equal(catalog.validatePublicTrackId("archive", "../secret"), null);
  assert.equal(
    catalog.validatePublicTrackId("archive", "a".repeat(161)),
    null
  );
});

test("public rate limiter enforces per-IP limits, Retry-After header, and window reset", async () => {
  rateLimit.resetPublicRateLimitStore();

  const reqWithXff = new Request("https://example.com/api/public/search", {
    headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
  });
  assert.equal(rateLimit.extractClientIp(reqWithXff), "203.0.113.10");

  const reqWithRealIp = new Request("https://example.com/api/public/search", {
    headers: { "x-real-ip": "198.51.100.42" },
  });
  assert.equal(rateLimit.extractClientIp(reqWithRealIp), "198.51.100.42");

  const reqFallback = new Request("https://example.com/api/public/search");
  assert.equal(rateLimit.extractClientIp(reqFallback), "127.0.0.1");

  const baseNow = 1_700_000_000_000;
  const first = rateLimit.checkPublicRateLimit("203.0.113.10", "public-search", {
    limit: 2,
    windowMs: 10_000,
    now: baseNow,
  });
  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);

  const second = rateLimit.checkPublicRateLimit("203.0.113.10", "public-search", {
    limit: 2,
    windowMs: 10_000,
    now: baseNow + 1_000,
  });
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);

  const blocked = rateLimit.checkPublicRateLimit("203.0.113.10", "public-search", {
    limit: 2,
    windowMs: 10_000,
    now: baseNow + 2_500,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterSeconds, 8);

  const res = rateLimit.rateLimitExceededResponse(blocked.retryAfterSeconds);
  assert.equal(res.status, 429);
  assert.equal(res.headers.get("Retry-After"), "8");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const body = (await res.json()) as { code?: string; message?: string };
  assert.equal(body.code, "rate_limited");
  assert.equal(
    body.message,
    "Terlalu banyak permintaan. Silakan coba lagi sebentar."
  );

  const afterReset = rateLimit.checkPublicRateLimit(
    "203.0.113.10",
    "public-search",
    {
      limit: 2,
      windowMs: 10_000,
      now: baseNow + 10_001,
    }
  );
  assert.equal(afterReset.allowed, true);
  assert.equal(afterReset.remaining, 1);

  rateLimit.resetPublicRateLimitStore();
});

test("resolvePublicDirectStream falls back from Tidal DASH to direct CDN LOSSLESS without proxy URLs", async () => {
  const requestedQualities: string[] = [];

  const resolved = await catalog.resolvePublicDirectStream({
    source: "tidal",
    id: "251380837",
    quality: "max",
    resolvers: {
      tidal: async ({ id, baseUrl, quality }) => {
        requestedQualities.push(String(quality));
        if (quality === "HI_RES_LOSSLESS") {
          return makeBaseStream({
            url: `${baseUrl}/dash/${id}.mpd?quality=HI_RES_LOSSLESS`,
            manifest: "dash",
            quality: "Hi-Res Lossless | FLAC 24-bit 96kHz",
          });
        }
        return makeBaseStream({
          url: "https://sp-ad-cf.audio.tidal.com/mediatracks/251380837.flac",
          manifest: "none",
          codec: "flac",
          container: "flac",
          quality: "Lossless | FLAC 16-bit 44.1kHz",
        });
      },
    },
  });

  assert.deepEqual(requestedQualities, ["HI_RES_LOSSLESS", "LOSSLESS"]);
  assert.equal(resolved.id, "251380837");
  assert.equal(resolved.source, "tidal");
  assert.equal(
    resolved.streamUrl,
    "https://sp-ad-cf.audio.tidal.com/mediatracks/251380837.flac"
  );
  assert.equal(resolved.mimeType, "audio/flac");
  assert.equal(resolved.streamUrl.includes("/dash/"), false);
  assert.equal(resolved.streamUrl.includes("direct-only.invalid"), false);
  assert.equal(resolved.streamUrl.includes("ADMIN_MANIFEST_KEY"), false);
});

test("resolvePublicDirectStream supports high-only Tidal request and rejects non-direct streams", async () => {
  const highOnlyCalls: string[] = [];
  const highResolved = await catalog.resolvePublicDirectStream({
    source: "tidal",
    id: "12345",
    quality: "high",
    resolvers: {
      tidal: async ({ quality }) => {
        highOnlyCalls.push(String(quality));
        return makeBaseStream({
          url: "https://sp-ad-cf.audio.tidal.com/mediatracks/12345.m4a",
          codec: "aac",
          container: "m4a",
          quality: "High | AAC 320kbps",
        });
      },
    },
  });

  assert.deepEqual(highOnlyCalls, ["HIGH"]);
  assert.equal(highResolved.mimeType, "audio/mp4");

  await assert.rejects(
    () =>
      catalog.resolvePublicDirectStream({
        source: "tidal",
        id: "99999",
        quality: "max",
        resolvers: {
          tidal: async ({ baseUrl, id }) =>
            makeBaseStream({
              url: `${baseUrl}/dash/${id}.mpd`,
              manifest: "dash",
            }),
        },
      }),
    (err: Error & { status?: number }) => err.status === 404
  );

  assert.equal(catalog.codecToMimeType("flac"), "audio/flac");
  assert.equal(catalog.codecToMimeType("mp3"), "audio/mpeg");
  assert.equal(catalog.codecToMimeType("vorbis", "ogg"), "audio/ogg");
  assert.equal(catalog.codecToMimeType("aac", "m4a"), "audio/mp4");
});

test("sanitizePublicErrorMessage redacts sensitive internal details and URLs", () => {
  const fallback = "Terjadi kesalahan sementara.";

  assert.equal(
    catalog.sanitizePublicErrorMessage(
      new Error("Failed fetching NETEASE_API_URL at https://private.internal/api"),
      fallback
    ),
    fallback
  );
  assert.equal(
    catalog.sanitizePublicErrorMessage(
      new Error("Invalid ADMIN_MANIFEST_KEY or token expired"),
      fallback
    ),
    fallback
  );
  assert.equal(
    catalog.sanitizePublicErrorMessage(
      new Error("Client secret mismatch on upstream"),
      fallback
    ),
    fallback
  );
  assert.equal(
    catalog.sanitizePublicErrorMessage(
      new Error("Pencarian melebihi batas waktu upstream."),
      fallback
    ),
    "Pencarian melebihi batas waktu upstream."
  );
});

test("resolvePublicDirectStream supports Tidal Hi-Res Lossless public DASH MPD when baseUrl is provided", async () => {
  const requestedQualities: string[] = [];

  const resolved = await catalog.resolvePublicDirectStream({
    source: "tidal",
    id: "251380837",
    quality: "max",
    baseUrl: "https://bassnyamendutmendut.vercel.app",
    resolvers: {
      tidal: async ({ id, baseUrl, quality }) => {
        requestedQualities.push(String(quality));
        return makeBaseStream({
          url: `${baseUrl}/dash/${id}.mpd?quality=HI_RES_LOSSLESS`,
          manifest: "dash",
          codec: "flac",
          container: "flac",
          quality: "Hi-Res · 24-bit / 96 kHz",
        });
      },
    },
  });

  assert.deepEqual(requestedQualities, ["HI_RES_LOSSLESS"]);
  assert.equal(resolved.id, "251380837");
  assert.equal(resolved.source, "tidal");
  assert.equal(resolved.manifest, "dash");
  assert.equal(
    resolved.streamUrl,
    "https://bassnyamendutmendut.vercel.app/api/public/dash/251380837.mpd?quality=HI_RES_LOSSLESS"
  );
  assert.equal(resolved.streamUrl.includes("/u/"), false);
  assert.equal(resolved.streamUrl.includes("ADMIN_MANIFEST_KEY"), false);
  assert.equal(catalog.validatePublicQuality("hi_res_lossless"), "max");
});

test("existing private manifest and admin guards remain untouched and public routes never reference secrets", () => {
  const rootManifest = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/manifest.json/route.ts"),
    "utf8"
  );
  assert.match(rootManifest, /privateAddonForbiddenResponse\(/);
  assert.match(rootManifest, /privateAddonForbiddenHeadResponse\(/);

  const tokenManifest = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/u/[token]/manifest.json/route.ts"),
    "utf8"
  );
  assert.match(tokenManifest, /isValidManifestToken\(/);
  assert.match(tokenManifest, /privateAddonForbiddenResponse\(/);

  const adminManifest = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/api/admin/manifest/route.ts"),
    "utf8"
  );
  assert.match(adminManifest, /requireAdminAuth\(/);

  const publicSearch = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/api/public/search/route.ts"),
    "utf8"
  );
  const publicStream = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/api/public/stream/route.ts"),
    "utf8"
  );
  const publicDash = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/api/public/dash/[id]/route.ts"),
    "utf8"
  );
  const publicDashSegment = fs.readFileSync(
    path.join(REPO_ROOT, "src/app/api/public/dash-segment/route.ts"),
    "utf8"
  );

  // Public web search must stay restricted to Tidal only.
  assert.equal(publicSearch.includes("searchNetEaseTracks"), false);
  assert.equal(publicSearch.includes("searchArchiveTracks"), false);
  assert.match(publicDashSegment, /isAllowedTidalCdnUrl\(/);

  for (const content of [
    publicSearch,
    publicStream,
    publicDash,
    publicDashSegment,
  ]) {
    assert.equal(content.includes("ADMIN_MANIFEST_KEY"), false);
    assert.equal(content.includes("NETEASE_API_URL"), false);
  }
});
