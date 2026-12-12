import type { PublicTrack } from "../components/types";

export type PlaylistPlatform =
  | "tidal"
  | "spotify"
  | "apple_music"
  | "youtube"
  | "youtube_music";

export interface ExtractedTrackQuery {
  title: string;
  artist: string;
}

export interface PlaylistImportResult {
  platform: PlaylistPlatform;
  playlistTitle: string;
  tracks: PublicTrack[];
  totalExtracted: number;
  matchedCount: number;
}

export class PlaylistImportError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "playlist_import_error") {
    super(message);
    this.name = "PlaylistImportError";
    this.status = status;
    this.code = code;
  }
}

const MAX_IMPORT_TRACKS = 25;
const FETCH_TIMEOUT_MS = 6_000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function detectPlaylistUrl(rawUrl: string): {
  platform: PlaylistPlatform;
  kind: "playlist" | "album";
  id: string;
  normalizedUrl: string;
} | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const path = parsed.pathname;

  // Tidal: tidal.com/browse/playlist/<uuid> or tidal.com/playlist/<uuid> or /album/<id>
  if (host === "tidal.com" || host === "listen.tidal.com") {
    const playlistMatch = /\/(?:browse\/)?playlist\/([0-9a-fA-F-]{8,})/i.exec(
      path
    );
    if (playlistMatch) {
      return {
        platform: "tidal",
        kind: "playlist",
        id: playlistMatch[1],
        normalizedUrl: parsed.toString(),
      };
    }
    const albumMatch = /\/(?:browse\/)?album\/(\d+)/i.exec(path);
    if (albumMatch) {
      return {
        platform: "tidal",
        kind: "album",
        id: albumMatch[1],
        normalizedUrl: parsed.toString(),
      };
    }
  }

  // Spotify: open.spotify.com/playlist/<id> or /album/<id>
  if (host === "open.spotify.com") {
    const playlistMatch = /\/playlist\/([A-Za-z0-9]+)/.exec(path);
    if (playlistMatch) {
      return {
        platform: "spotify",
        kind: "playlist",
        id: playlistMatch[1],
        normalizedUrl: `https://open.spotify.com/embed/playlist/${playlistMatch[1]}`,
      };
    }
    const albumMatch = /\/album\/([A-Za-z0-9]+)/.exec(path);
    if (albumMatch) {
      return {
        platform: "spotify",
        kind: "album",
        id: albumMatch[1],
        normalizedUrl: `https://open.spotify.com/embed/album/${albumMatch[1]}`,
      };
    }
  }

  // Apple Music: music.apple.com/<country>/playlist/<slug>/<id> or /album/<slug>/<id>
  if (host === "music.apple.com") {
    const playlistMatch = /\/playlist\/[^/]+\/(pl\.[A-Za-z0-9-]+)/i.exec(path);
    if (playlistMatch) {
      return {
        platform: "apple_music",
        kind: "playlist",
        id: playlistMatch[1],
        normalizedUrl: parsed.toString(),
      };
    }
    const albumMatch = /\/album\/[^/]+\/(\d+)/i.exec(path);
    if (albumMatch) {
      return {
        platform: "apple_music",
        kind: "album",
        id: albumMatch[1],
        normalizedUrl: parsed.toString(),
      };
    }
  }

  // YouTube & YouTube Music: youtube.com/playlist?list=<id> or music.youtube.com/playlist?list=<id>
  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com"
  ) {
    const listId = parsed.searchParams.get("list")?.trim();
    if (listId && /^[A-Za-z0-9_-]{8,}$/.test(listId)) {
      const platform: PlaylistPlatform =
        host === "music.youtube.com" ? "youtube_music" : "youtube";
      return {
        platform,
        kind: "playlist",
        id: listId,
        normalizedUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
      };
    }
  }

  return null;
}

async function fetchHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "en-US,en;q=0.9",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new PlaylistImportError(
        `Gagal mengakses halaman playlist (HTTP ${res.status}). Pastikan playlist bersifat publik.`,
        400,
        "playlist_fetch_failed"
      );
    }
    return await res.text();
  } catch (err) {
    if (err instanceof PlaylistImportError) throw err;
    throw new PlaylistImportError(
      "Gagal mengunduh data playlist. Periksa tautan atau coba lagi.",
      502,
      "playlist_fetch_failed"
    );
  } finally {
    clearTimeout(timer);
  }
}

export function extractSpotifyEmbedTracks(html: string): {
  title: string;
  tracks: ExtractedTrackQuery[];
} {
  const nextDataMatch =
    /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!nextDataMatch?.[1]) {
    throw new PlaylistImportError(
      "Tidak dapat membaca daftar lagu dari tautan Spotify ini. Pastikan playlist bersifat publik.",
      400,
      "spotify_parse_failed"
    );
  }

  try {
    const json = JSON.parse(nextDataMatch[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: string;
                trackList?: Array<{
                  title?: string;
                  subtitle?: string;
                }>;
              };
            };
          };
        };
      };
    };

    const entity = json.props?.pageProps?.state?.data?.entity;
    const title = entity?.name?.trim() || "Spotify Playlist";
    const trackList = Array.isArray(entity?.trackList) ? entity.trackList : [];
    const tracks: ExtractedTrackQuery[] = [];

    for (const item of trackList) {
      const trackTitle = item.title?.trim();
      const artist = item.subtitle?.trim() || "";
      if (trackTitle) {
        tracks.push({ title: trackTitle, artist });
      }
      if (tracks.length >= MAX_IMPORT_TRACKS) break;
    }

    return { title, tracks };
  } catch {
    throw new PlaylistImportError(
      "Format data Spotify tidak dikenali.",
      400,
      "spotify_parse_failed"
    );
  }
}

export function extractAppleMusicTracks(html: string): {
  title: string;
  tracks: ExtractedTrackQuery[];
} {
  const ldJsonRegex =
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = ldJsonRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]) as {
        name?: string;
        track?: Array<{
          name?: string;
          byArtist?: { name?: string } | Array<{ name?: string }>;
        }>;
      };
      if (Array.isArray(parsed.track) && parsed.track.length > 0) {
        const title = parsed.name?.trim() || "Apple Music Playlist";
        const tracks: ExtractedTrackQuery[] = [];
        for (const item of parsed.track) {
          const trackTitle = item.name?.trim();
          let artist = "";
          if (Array.isArray(item.byArtist)) {
            artist = item.byArtist
              .map((a) => a.name?.trim())
              .filter(Boolean)
              .join(", ");
          } else if (item.byArtist?.name) {
            artist = item.byArtist.name.trim();
          }
          if (trackTitle) {
            tracks.push({ title: trackTitle, artist });
          }
          if (tracks.length >= MAX_IMPORT_TRACKS) break;
        }
        return { title, tracks };
      }
    } catch {
      // Try next ld+json block
    }
  }

  throw new PlaylistImportError(
    "Tidak dapat membaca daftar lagu dari tautan Apple Music ini. Pastikan playlist bersifat publik.",
    400,
    "apple_music_parse_failed"
  );
}

function cleanYouTubeTitle(rawTitle: string): {
  title: string;
  artistHint: string;
} {
  const cleaned = rawTitle
    .replace(/\s*\((?:Official\s*(?:Music\s*)?Video|Audio|Lyric\s*Video|Visualizer|HD|4K)[^)]*\)/gi, "")
    .replace(/\s*\[(?:Official\s*(?:Music\s*)?Video|Audio|Lyric\s*Video|Visualizer|HD|4K)[^\]]*\]/gi, "")
    .trim();

  const dashSplit = cleaned.split(/\s+-\s+/);
  if (dashSplit.length >= 2) {
    return {
      artistHint: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(" - ").trim(),
    };
  }
  return { title: cleaned, artistHint: "" };
}

export function extractYouTubeTracks(html: string): {
  title: string;
  tracks: ExtractedTrackQuery[];
} {
  const marker = "var ytInitialData = ";
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) {
    throw new PlaylistImportError(
      "Tidak dapat membaca daftar lagu dari tautan YouTube ini. Pastikan playlist bersifat publik.",
      400,
      "youtube_parse_failed"
    );
  }

  const jsonStart = startIdx + marker.length;
  const endIdx = html.indexOf(";</script>", jsonStart);
  if (endIdx === -1) {
    throw new PlaylistImportError(
      "Format data YouTube tidak dikenali.",
      400,
      "youtube_parse_failed"
    );
  }

  try {
    const data = JSON.parse(html.slice(jsonStart, endIdx)) as Record<
      string,
      unknown
    >;

    const playlistTitle =
      (
        (
          (data.metadata as Record<string, unknown> | undefined)
            ?.playlistMetadataRenderer as Record<string, unknown> | undefined
        )?.title as string | undefined
      )?.trim() || "YouTube Playlist";

    const tracks: ExtractedTrackQuery[] = [];
    const seen = new Set<string>();

    const walk = (node: unknown) => {
      if (tracks.length >= MAX_IMPORT_TRACKS || !node || typeof node !== "object") {
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) {
          walk(item);
          if (tracks.length >= MAX_IMPORT_TRACKS) break;
        }
        return;
      }

      const obj = node as Record<string, unknown>;
      const renderer = obj.playlistVideoRenderer as
        | {
            title?: { runs?: Array<{ text?: string }>; simpleText?: string };
            shortBylineText?: { runs?: Array<{ text?: string }> };
          }
        | undefined;

      if (renderer) {
        const rawTitle =
          renderer.title?.runs?.[0]?.text || renderer.title?.simpleText || "";
        const rawChannel =
          renderer.shortBylineText?.runs?.[0]?.text
            ?.replace(/\s*-\s*Topic$/i, "")
            .trim() || "";

        if (rawTitle && !/^\[(Deleted|Private)\s+video\]$/i.test(rawTitle)) {
          const { title, artistHint } = cleanYouTubeTitle(rawTitle);
          const artist = artistHint || rawChannel;
          const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
          if (title && !seen.has(key)) {
            seen.add(key);
            tracks.push({ title, artist });
          }
        }
        return;
      }

      for (const value of Object.values(obj)) {
        walk(value);
        if (tracks.length >= MAX_IMPORT_TRACKS) break;
      }
    };

    walk(data);

    if (tracks.length === 0) {
      throw new PlaylistImportError(
        "Playlist YouTube ini kosong atau bersifat privat.",
        400,
        "youtube_empty_playlist"
      );
    }

    return { title: playlistTitle, tracks };
  } catch (err) {
    if (err instanceof PlaylistImportError) throw err;
    throw new PlaylistImportError(
      "Gagal memproses data playlist YouTube.",
      400,
      "youtube_parse_failed"
    );
  }
}

async function matchTracksOnTidal(
  queries: ExtractedTrackQuery[]
): Promise<PublicTrack[]> {
  const [{ toPublicTrack }, { searchTracks }] = await Promise.all([
    import("./public-catalog"),
    import("./tidal-client"),
  ]);
  const CONCURRENCY = 5;
  const matched: PublicTrack[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < queries.length; i += CONCURRENCY) {
    const batch = queries.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (item) => {
        const q = item.artist ? `${item.title} ${item.artist}` : item.title;
        const found = await searchTracks({
          query: q,
          limit: 3,
          title: item.title,
          artist: item.artist || undefined,
        });
        return found[0] ?? null;
      })
    );

    for (const res of results) {
      if (res.status === "fulfilled" && res.value) {
        const pub = toPublicTrack(res.value, "tidal");
        if (!seenIds.has(pub.id)) {
          seenIds.add(pub.id);
          matched.push(pub);
        }
      }
    }
  }

  return matched;
}

export async function importPublicPlaylist(
  rawUrl: string
): Promise<PlaylistImportResult> {
  const detected = detectPlaylistUrl(rawUrl);
  if (!detected) {
    throw new PlaylistImportError(
      "Tautan tidak dikenali. Gunakan link playlist/album publik dari Tidal, Spotify, Apple Music, YouTube, atau YouTube Music.",
      400,
      "unsupported_playlist_url"
    );
  }

  if (detected.platform === "tidal") {
    const [{ toPublicTrack }, { getAlbumById, getPlaylistById }] =
      await Promise.all([
        import("./public-catalog"),
        import("./tidal-client"),
      ]);
    if (detected.kind === "album") {
      const album = await getAlbumById(detected.id);
      const tracks = (album.tracks ?? [])
        .slice(0, MAX_IMPORT_TRACKS)
        .map((t) => toPublicTrack(t, "tidal"));
      return {
        platform: "tidal",
        playlistTitle: album.title || "Tidal Album",
        tracks,
        totalExtracted: tracks.length,
        matchedCount: tracks.length,
      };
    }

    const playlist = await getPlaylistById(detected.id);
    const tracks = (playlist.tracks ?? [])
      .slice(0, MAX_IMPORT_TRACKS)
      .map((t) => toPublicTrack(t, "tidal"));
    return {
      platform: "tidal",
      playlistTitle: playlist.title || "Tidal Playlist",
      tracks,
      totalExtracted: tracks.length,
      matchedCount: tracks.length,
    };
  }

  const html = await fetchHtml(detected.normalizedUrl);
  let extracted: { title: string; tracks: ExtractedTrackQuery[] };

  if (detected.platform === "spotify") {
    extracted = extractSpotifyEmbedTracks(html);
  } else if (detected.platform === "apple_music") {
    extracted = extractAppleMusicTracks(html);
  } else {
    extracted = extractYouTubeTracks(html);
  }

  if (extracted.tracks.length === 0) {
    throw new PlaylistImportError(
      "Tidak ada lagu yang ditemukan di playlist tersebut.",
      400,
      "empty_playlist"
    );
  }

  const matchedTracks = await matchTracksOnTidal(extracted.tracks);
  if (matchedTracks.length === 0) {
    throw new PlaylistImportError(
      "Lagu pada playlist tersebut tidak ditemukan di katalog Tidal.",
      404,
      "no_matching_tracks"
    );
  }

  return {
    platform: detected.platform,
    playlistTitle: extracted.title,
    tracks: matchedTracks,
    totalExtracted: extracted.tracks.length,
    matchedCount: matchedTracks.length,
  };
}
