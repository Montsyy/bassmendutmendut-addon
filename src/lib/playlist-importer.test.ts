import test from "node:test";
import assert from "node:assert/strict";
import type * as ImporterModule from "./playlist-importer";

const importer = (await import(
  new URL("./playlist-importer.ts", import.meta.url).href
)) as typeof ImporterModule;

test("detectPlaylistUrl recognizes Tidal, Spotify, Apple Music, YouTube, and YouTube Music URLs", () => {
  const tidalPlaylist = importer.detectPlaylistUrl(
    "https://tidal.com/browse/playlist/12345678-1234-1234-1234-1234567890ab"
  );
  assert.equal(tidalPlaylist?.platform, "tidal");
  assert.equal(tidalPlaylist?.kind, "playlist");

  const tidalAlbum = importer.detectPlaylistUrl(
    "https://listen.tidal.com/album/251380837"
  );
  assert.equal(tidalAlbum?.platform, "tidal");
  assert.equal(tidalAlbum?.kind, "album");
  assert.equal(tidalAlbum?.id, "251380837");

  const spotify = importer.detectPlaylistUrl(
    "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc"
  );
  assert.equal(spotify?.platform, "spotify");
  assert.equal(
    spotify?.normalizedUrl,
    "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M"
  );

  const apple = importer.detectPlaylistUrl(
    "https://music.apple.com/id/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb"
  );
  assert.equal(apple?.platform, "apple_music");
  assert.equal(apple?.kind, "playlist");

  const yt = importer.detectPlaylistUrl(
    "https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI"
  );
  assert.equal(yt?.platform, "youtube");
  assert.equal(yt?.id, "PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI");

  const ytm = importer.detectPlaylistUrl(
    "https://music.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs"
  );
  assert.equal(ytm?.platform, "youtube_music");

  assert.equal(importer.detectPlaylistUrl("https://example.com/music"), null);
  assert.equal(importer.detectPlaylistUrl("not a url"), null);
});

test("extractSpotifyEmbedTracks parses __NEXT_DATA__ trackList", () => {
  const html = `
    <html><body>
      <script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
        props: {
          pageProps: {
            state: {
              data: {
                entity: {
                  name: "Chill Mix",
                  trackList: [
                    { title: "One More Time", subtitle: "Daft Punk" },
                    { title: "Get Lucky", subtitle: "Daft Punk, Pharrell Williams" },
                  ],
                },
              },
            },
          },
        },
      })}</script>
    </body></html>
  `;

  const parsed = importer.extractSpotifyEmbedTracks(html);
  assert.equal(parsed.title, "Chill Mix");
  assert.deepEqual(parsed.tracks, [
    { title: "One More Time", artist: "Daft Punk" },
    { title: "Get Lucky", artist: "Daft Punk, Pharrell Williams" },
  ]);
});

test("extractAppleMusicTracks parses application/ld+json playlist tracks", () => {
  const html = `
    <html><head>
      <script type="application/ld+json">${JSON.stringify({
        "@type": "MusicPlaylist",
        name: "Apple Top 25",
        track: [
          { name: "Birds of a Feather", byArtist: { name: "Billie Eilish" } },
          { name: "Espresso", byArtist: [{ name: "Sabrina Carpenter" }] },
        ],
      })}</script>
    </head></html>
  `;

  const parsed = importer.extractAppleMusicTracks(html);
  assert.equal(parsed.title, "Apple Top 25");
  assert.deepEqual(parsed.tracks, [
    { title: "Birds of a Feather", artist: "Billie Eilish" },
    { title: "Espresso", artist: "Sabrina Carpenter" },
  ]);
});

test("extractYouTubeTracks parses ytInitialData and cleans video suffixes", () => {
  const ytData = {
    metadata: {
      playlistMetadataRenderer: { title: "My YT Mix" },
    },
    contents: {
      items: [
        {
          playlistVideoRenderer: {
            title: {
              runs: [{ text: "Daft Punk - Instant Crush (Official Video)" }],
            },
            shortBylineText: {
              runs: [{ text: "Daft Punk - Topic" }],
            },
          },
        },
      ],
    },
  };
  const html = `<script>var ytInitialData = ${JSON.stringify(ytData)};</script>`;

  const parsed = importer.extractYouTubeTracks(html);
  assert.equal(parsed.title, "My YT Mix");
  assert.deepEqual(parsed.tracks, [
    { title: "Instant Crush", artist: "Daft Punk" },
  ]);
});
