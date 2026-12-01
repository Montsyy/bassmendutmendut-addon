import test from "node:test";
import assert from "node:assert/strict";
import type * as NetEaseModule from "./netease";

const netease = (await import(
  new URL("./netease.ts", import.meta.url).href
)) as typeof NetEaseModule;

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("NetEase direct mode sends required headers and filters VIP search tracks", async () => {
  const prevApiUrl = process.env.NETEASE_API_URL;
  delete process.env.NETEASE_API_URL;

  try {
    const calls: Array<{ url: string; headers: Headers }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = new Headers(init?.headers);
      calls.push({ url, headers });
      return jsonRes({
        code: 200,
        result: {
          songs: [
            {
              id: 1001,
              name: "Free Song",
              fee: 0,
              dt: 215000,
              ar: [{ name: "Artist One" }],
              al: { id: 10, name: "Album One", picUrl: "http://p1.music.126.net/a.jpg" },
              privilege: { fee: 0, pl: 320000, maxbr: 999000, maxBrLevel: "lossless" },
            },
            {
              id: 1002,
              name: "VIP Only Song",
              fee: 1,
              dt: 200000,
              ar: [{ name: "VIP Artist" }],
              al: { id: 11, name: "VIP Album" },
              privilege: { fee: 1, payed: 0, pl: 0 },
            },
            {
              id: 1003,
              name: "Taken Down Song",
              fee: 0,
              dt: 180000,
              ar: [{ name: "Ghost" }],
              al: { id: 12, name: "Gone" },
              privilege: { st: -200 },
            },
          ],
        },
      });
    };

    const tracks = await netease.searchNetEaseBitChordTracks(
      { query: "Free Song", limit: 10 },
      { fetchImpl: mockFetch }
    );

    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.startsWith("https://music.163.com/api/cloudsearch/pc"));
    assert.equal(calls[0].headers.get("X-Real-IP"), "211.161.244.70");
    assert.equal(calls[0].headers.get("Referer"), "https://music.163.com");
    assert.ok(calls[0].headers.get("User-Agent"));

    assert.equal(tracks.length, 1);
    assert.equal(tracks[0].id, "1001");
    assert.equal(tracks[0].title, "Free Song");
    assert.equal(tracks[0].artist, "Artist One");
    assert.equal(tracks[0].audioQuality, "LOSSLESS");
    assert.equal(tracks[0].atmos, false);
  } finally {
    if (prevApiUrl === undefined) delete process.env.NETEASE_API_URL;
    else process.env.NETEASE_API_URL = prevApiUrl;
  }
});

test("NetEase custom-api mode uses NETEASE_API_URL /cloudsearch and /song/url/v1", async () => {
  const prevApiUrl = process.env.NETEASE_API_URL;
  process.env.NETEASE_API_URL = "https://ncm.example.com/";

  try {
    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      if (url.includes("/song/url/v1")) {
        return jsonRes({
          code: 200,
          data: [
            {
              id: 555,
              url: "https://m801.music.126.net/direct/555.flac",
              type: "flac",
              level: "lossless",
              fee: 8,
              freeTrialInfo: null,
              code: 200,
            },
          ],
        });
      }
      return jsonRes({ code: 200, result: { songs: [] } });
    };

    const stream = await netease.resolveNetEaseStream(
      { id: "555" },
      { fetchImpl: mockFetch }
    );

    assert.equal(requestedUrls.length, 1);
    assert.equal(
      requestedUrls[0],
      "https://ncm.example.com/song/url/v1?id=555&level=lossless"
    );
    assert.equal(stream.url, "https://m801.music.126.net/direct/555.flac");
    assert.equal(stream.quality, "NetEase Non-VIP | FLAC");
    assert.equal(stream.codec, "flac");
    assert.equal(stream.container, "flac");
    assert.equal(stream.manifest, "none");
    assert.equal(stream.encrypted, false);
  } finally {
    if (prevApiUrl === undefined) delete process.env.NETEASE_API_URL;
    else process.env.NETEASE_API_URL = prevApiUrl;
  }
});

test("NetEase strict Non-VIP filter walks lossless -> exhigh -> higher -> standard and rejects trial/null/fee=1", async () => {
  const prevApiUrl = process.env.NETEASE_API_URL;
  process.env.NETEASE_API_URL = "https://ncm.example.com";

  try {
    const levelsCalled: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const level = url.searchParams.get("level") ?? "";
      levelsCalled.push(level);

      if (level === "lossless") {
        // Trial clip must be skipped
        return jsonRes({
          code: 200,
          data: [
            {
              id: 777,
              url: "https://m7.music.126.net/trial.flac",
              fee: 1,
              freeTrialInfo: { start: 0, end: 30 },
              code: 200,
            },
          ],
        });
      }
      if (level === "exhigh") {
        // Null URL must be skipped
        return jsonRes({
          code: 200,
          data: [{ id: 777, url: null, fee: 0, freeTrialInfo: null, code: 200 }],
        });
      }
      if (level === "higher") {
        // fee === 1 without confirmed full non-trial URL must be skipped
        return jsonRes({
          code: 200,
          data: [
            {
              id: 777,
              url: "https://m7.music.126.net/vip-unverified.mp3",
              fee: 1,
              payed: 0,
              freeTrialInfo: null,
              code: 200,
            },
          ],
        });
      }
      // standard succeeds as free non-trial URL
      return jsonRes({
        code: 200,
        data: [
          {
            id: 777,
            url: "https://m7.music.126.net/full-standard.mp3",
            type: "mp3",
            level: "standard",
            br: 128000,
            fee: 0,
            freeTrialInfo: null,
            code: 200,
          },
        ],
      });
    };

    const stream = await netease.resolveNetEaseStream(
      { id: "777" },
      { fetchImpl: mockFetch }
    );

    assert.deepEqual(levelsCalled, ["lossless", "exhigh", "higher", "standard"]);
    assert.equal(stream.url, "https://m7.music.126.net/full-standard.mp3");
    assert.equal(stream.quality, "NetEase Non-VIP | MP3 128kbps");
    assert.equal(stream.manifest, "none");
  } finally {
    if (prevApiUrl === undefined) delete process.env.NETEASE_API_URL;
    else process.env.NETEASE_API_URL = prevApiUrl;
  }
});

test("NetEase formats exhigh MP3 320kbps and rejects when all levels are VIP/preview", async () => {
  const prevApiUrl = process.env.NETEASE_API_URL;
  process.env.NETEASE_API_URL = "https://ncm.example.com";

  try {
    const exhighFetch: typeof fetch = async (input) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const level = url.searchParams.get("level");
      if (level === "lossless") {
        return jsonRes({ code: 200, data: [{ id: 888, url: "", code: 200 }] });
      }
      return jsonRes({
        code: 200,
        data: [
          {
            id: 888,
            url: "https://m8.music.126.net/320.mp3",
            type: "mp3",
            level: "exhigh",
            br: 320000,
            fee: 8,
            freeTrialInfo: null,
            code: 200,
          },
        ],
      });
    };

    const stream = await netease.resolveNetEaseStream(
      { id: "888" },
      { fetchImpl: exhighFetch }
    );
    assert.equal(stream.quality, "NetEase Non-VIP | MP3 320kbps");
    assert.equal(stream.bitrate, 320000);

    const previewOnlyFetch: typeof fetch = async () =>
      jsonRes({
        code: 200,
        data: [
          {
            id: 999,
            url: "https://m8.music.126.net/preview30s.mp3",
            fee: 0,
            time: 30000,
            freeTrialInfo: null,
            code: 200,
          },
        ],
      });

    await assert.rejects(
      () =>
        netease.resolveNetEaseStream(
          { id: "999", expectedDurationMs: 240000 },
          { fetchImpl: previewOnlyFetch }
        ),
      (err: unknown) =>
        err instanceof netease.NetEaseProviderError && err.status === 404
    );
  } finally {
    if (prevApiUrl === undefined) delete process.env.NETEASE_API_URL;
    else process.env.NETEASE_API_URL = prevApiUrl;
  }
});

test("NetEase health probe returns sanitized mode and never leaks NETEASE_API_URL", async () => {
  const prevApiUrl = process.env.NETEASE_API_URL;
  const secretUrl = "https://secret-internal-ncm.example.net:8443/token-xyz";
  process.env.NETEASE_API_URL = secretUrl;

  try {
    const healthy = await netease.probeNetEaseHealth({
      fetchImpl: async () => jsonRes({ code: 200, result: { songs: [] } }),
    });
    assert.equal(healthy.status, "healthy");
    assert.equal(healthy.mode, "custom-api");
    assert.ok(!healthy.detail.includes(secretUrl));

    const offline = await netease.probeNetEaseHealth({
      fetchImpl: async () => {
        throw new Error(`connect ECONNREFUSED ${secretUrl}`);
      },
    });
    assert.equal(offline.status, "offline");
    assert.equal(offline.mode, "custom-api");
    assert.ok(!offline.detail.includes(secretUrl));
  } finally {
    if (prevApiUrl === undefined) delete process.env.NETEASE_API_URL;
    else process.env.NETEASE_API_URL = prevApiUrl;
  }
});
