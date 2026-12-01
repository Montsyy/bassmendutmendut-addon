import test from "node:test";
import assert from "node:assert/strict";
import type * as ArchiveModule from "./archive";

const archive = (await import(
  new URL("./archive.ts", import.meta.url).href
)) as typeof ArchiveModule;

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Archive search builds expected advancedsearch.php query and User-Agent", async () => {
  const calls: Array<{ url: string; userAgent: string | null }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const headers = new Headers(init?.headers);
    calls.push({ url, userAgent: headers.get("User-Agent") });
    return jsonRes({
      response: {
        docs: [
          {
            identifier: "gd1977-05-08.sbd",
            title: "Grateful Dead Live at Barton Hall",
            creator: ["Grateful Dead"],
            downloads: 999999,
          },
        ],
      },
    });
  };

  const results = await archive.searchArchiveBitChordTracks(
    { query: "Barton Hall", limit: 20 },
    { fetchImpl: mockFetch }
  );

  assert.equal(calls.length, 1);
  assert.ok(
    calls[0].url.startsWith(
      "https://archive.org/advancedsearch.php?q=(title:(Barton%20Hall)+OR+creator:(Barton%20Hall))+AND+mediatype:audio&fl[]=identifier,title,creator,downloads&rows=20&output=json"
    )
  );
  assert.ok(calls[0].userAgent && calls[0].userAgent.includes("bassnyamendutmendut"));

  assert.equal(results.length, 1);
  assert.equal(results[0].id, "gd1977-05-08.sbd");
  assert.equal(results[0].title, "Grateful Dead Live at Barton Hall");
  assert.equal(results[0].artist, "Grateful Dead");
  assert.equal(results[0].atmos, false);
});

test("Archive stream selection enforces 24bit Flac > Flac > VBR MP3 > MP3 > Ogg Vorbis and ignores non-audio", async () => {
  const files = [
    { name: "item_meta.xml", format: "Metadata", source: "metadata" },
    { name: "item_meta.sqlite", format: "Metadata" },
    { name: "cover.jpg", format: "JPEG" },
    { name: "track01_spectrogram.png", format: "PNG" },
    { name: "track01.ogg", format: "Ogg Vorbis" },
    { name: "track01.mp3", format: "MP3", bitrate: "192" },
    { name: "track01_vbr.mp3", format: "VBR MP3", bitrate: "256" },
    { name: "track01.flac", format: "Flac", sample_rate: "44100" },
    { name: "hi_res/track 01.flac", format: "24bit Flac", sample_rate: "96000" },
  ];

  const picked24 = archive.selectBestArchiveAudioFile(files);
  assert.ok(picked24);
  assert.equal(picked24.format, "24bit Flac");
  assert.equal(picked24.file.name, "hi_res/track 01.flac");

  const picked16 = archive.selectBestArchiveAudioFile(
    files.filter((f) => f.format !== "24bit Flac")
  );
  assert.equal(picked16?.format, "Flac");

  const pickedVbr = archive.selectBestArchiveAudioFile(
    files.filter((f) => f.format !== "24bit Flac" && f.format !== "Flac")
  );
  assert.equal(pickedVbr?.format, "VBR MP3");

  const pickedMp3 = archive.selectBestArchiveAudioFile(
    files.filter(
      (f) =>
        f.format !== "24bit Flac" &&
        f.format !== "Flac" &&
        f.format !== "VBR MP3"
    )
  );
  assert.equal(pickedMp3?.format, "MP3");

  const pickedOgg = archive.selectBestArchiveAudioFile(
    files.filter((f) => f.format === "Ogg Vorbis" || f.name.endsWith(".xml"))
  );
  assert.equal(pickedOgg?.format, "Ogg Vorbis");

  const none = archive.selectBestArchiveAudioFile([
    { name: "meta.xml", format: "Metadata" },
    { name: "img_spectrogram.png", format: "PNG" },
    { name: "db.sqlite", format: "SQLite" },
  ]);
  assert.equal(none, null);
});

test("Archive resolveArchiveStream returns direct download URL and Internet Archive | <Format> label", async () => {
  const mockFetch: typeof fetch = async () =>
    jsonRes({
      metadata: {
        identifier: "my-item-123",
        title: "Public Domain Symphony",
        creator: "Orchestra",
      },
      files: [
        { name: "my-item-123_meta.xml", format: "Metadata", source: "metadata" },
        { name: "01 symphony.flac", format: "24bit Flac", sample_rate: "96000" },
        { name: "01 symphony.mp3", format: "VBR MP3", bitrate: "240" },
      ],
    });

  const stream = await archive.resolveArchiveStream(
    { id: "my-item-123" },
    { fetchImpl: mockFetch }
  );

  assert.equal(
    stream.url,
    "https://archive.org/download/my-item-123/01%20symphony.flac"
  );
  assert.equal(stream.quality, "Internet Archive | 24-bit FLAC");
  assert.equal(stream.codec, "flac");
  assert.equal(stream.container, "flac");
  assert.equal(stream.bitDepth, 24);
  assert.equal(stream.sampleRate, 96000);
  assert.equal(stream.manifest, "none");
  assert.equal(stream.encrypted, false);

  // Verify subdirectory encoding preserves "/"
  assert.equal(
    archive.buildArchiveDownloadUrl("my-item-123", "disc 1/02 track.flac"),
    "https://archive.org/download/my-item-123/disc%201/02%20track.flac"
  );
});

test("Archive throws 404 on dark items or items without audio files", async () => {
  await assert.rejects(
    () =>
      archive.resolveArchiveStream(
        { id: "dark-item" },
        { fetchImpl: async () => jsonRes({ is_dark: true }) }
      ),
    (err: unknown) =>
      err instanceof archive.ArchiveProviderError && err.status === 404
  );

  await assert.rejects(
    () =>
      archive.resolveArchiveStream(
        { id: "text-only" },
        {
          fetchImpl: async () =>
            jsonRes({
              metadata: { identifier: "text-only" },
              files: [{ name: "readme.txt", format: "Text" }],
            }),
        }
      ),
    (err: unknown) =>
      err instanceof archive.ArchiveProviderError && err.status === 404
  );
});

test("Archive health probe handles healthy, degraded, and offline states", async () => {
  const healthy = await archive.probeArchiveHealth({
    fetchImpl: async () => jsonRes({ response: { docs: [] } }),
  });
  assert.equal(healthy.status, "healthy");

  const degraded = await archive.probeArchiveHealth({
    fetchImpl: async () => jsonRes({}, 503),
  });
  assert.equal(degraded.status, "degraded");

  const offline = await archive.probeArchiveHealth({
    fetchImpl: async () => {
      throw new Error("Network unreachable");
    },
  });
  assert.equal(offline.status, "offline");
});
