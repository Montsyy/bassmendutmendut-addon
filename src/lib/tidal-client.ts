import {
  TidalPoolError,
  type TidalRequestContext,
  withTidalFailover,
} from "./tidal-pool";

const TIDAL_API_BASE = "https://api.tidal.com/v1";

export type CascadeQualityTier = "HI_RES_LOSSLESS" | "LOSSLESS" | "HIGH" | "LOW";

export type QualityTier =
  | "LOW"
  | "HIGH"
  | "LOSSLESS"
  | "HI_RES_LOSSLESS"
  | "DOLBY_ATMOS";

export type AtmosMode = "auto" | "off" | "strict";

export interface CoverArt {
  sm: string;
  md: string;
  lg: string;
}

export interface AudioQualityInfo {
  tier: QualityTier;
  bitDepth: number | null;
  sampleRate: number | null;
  codec: string;
  label: string;
}

export interface NormalizedTrack {
  id: string;
  title: string;
  artist: string;
  artists: string[];
  album: string;
  albumId?: string;
  albumArtist?: string;
  trackNumber: number | null;
  discNumber: number | null;
  releaseDate: string | null;
  year: number | null;
  duration: number | null;
  isrc: string | null;
  explicit: boolean;
  audioQuality: AudioQualityInfo;
  audioModes: string[];
  mediaMetadata?: { tags: string[] };
  isFlac?: boolean;
  coverArt: CoverArt | null;
  artworkURL: string | null;
  albumArtworkURL: string | null;
  format: string;
}

export interface BitChordSearchTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artworkURL: string | null;
  albumArtworkURL: string | null;
  format: string;
  audioQuality: string;
  audioMode: string;
  audioModes: string[];
  atmos: boolean;
  isrc: string | null;
}

export interface NormalizedAlbum {
  id: string;
  title: string;
  artists: string[];
  albumArtist: string;
  releaseDate: string | null;
  year: number | null;
  numberOfTracks: number | null;
  numberOfVolumes: number | null;
  duration: number | null;
  explicit: boolean;
  upc: string | null;
  copyright: string | null;
  audioQuality: string;
  audioModes: string[];
  coverArt: CoverArt | null;
  tracks?: NormalizedTrack[];
}

export interface NormalizedArtist {
  id: string;
  name: string;
  picture: CoverArt | null;
  popularity: number | null;
  artistTypes: string[];
  topTracks?: NormalizedTrack[];
  albums?: NormalizedAlbum[];
}

export interface NormalizedPlaylist {
  id: string;
  title: string;
  description: string | null;
  creator: string | null;
  numberOfTracks: number | null;
  duration: number | null;
  lastUpdated: string | null;
  coverArt: CoverArt | null;
  tracks?: NormalizedTrack[];
}

export interface AddonStream {
  url: string;
  format: string;
  quality: string;
  description?: string;
  mimeType?: string;
  codec: string;
  container: string;
  manifest: "none" | "dash" | "hls";
  encrypted: false;
  sampleRate: number | null;
  bitDepth: number | null;
  bitrate: number | null;
  isAtmos: boolean;
  audioMode: string;
  expiresAt: string;
}

interface RawTidalArtist {
  id?: number | string;
  name?: string;
}

interface RawTidalAlbum {
  id?: number | string;
  title?: string;
  cover?: string | null;
  releaseDate?: string | null;
  numberOfTracks?: number;
  numberOfVolumes?: number;
  duration?: number;
  explicit?: boolean;
  upc?: string | null;
  copyright?: string | null;
  audioQuality?: string;
  audioModes?: string[];
  artist?: RawTidalArtist;
  artists?: RawTidalArtist[];
  mediaMetadata?: { tags?: string[] };
}

interface RawTidalTrack {
  id?: number | string;
  title?: string;
  version?: string | null;
  duration?: number;
  trackNumber?: number;
  volumeNumber?: number;
  streamStartDate?: string | null;
  isrc?: string | null;
  explicit?: boolean;
  audioQuality?: string;
  audioModes?: string[];
  mediaMetadata?: { tags?: string[] };
  artist?: RawTidalArtist;
  artists?: RawTidalArtist[];
  album?: RawTidalAlbum;
}

interface RawTidalPlaylist {
  uuid?: string;
  title?: string;
  description?: string | null;
  creator?: { name?: string | null } | null;
  numberOfTracks?: number;
  duration?: number;
  lastUpdated?: string | null;
  squareImage?: string | null;
  image?: string | null;
}

interface RawPlaybackInfo {
  trackId?: number;
  audioQuality?: string;
  audioMode?: string;
  manifestMimeType?: string;
  manifest?: string;
  bitDepth?: number | null;
  sampleRate?: number | null;
}

const TIDAL_QUALITY_PLANS: Record<CascadeQualityTier, CascadeQualityTier[]> = {
  HI_RES_LOSSLESS: ["HI_RES_LOSSLESS", "LOSSLESS", "HIGH", "LOW"],
  LOSSLESS: ["LOSSLESS", "HIGH", "LOW"],
  HIGH: ["HIGH", "LOW"],
  LOW: ["LOW"],
};

export function stripTidalPrefix(rawId: string): string {
  const decoded = decodeURIComponent(rawId).trim();
  if (decoded.toLowerCase().startsWith("tidal:")) {
    return decoded.slice(6).trim();
  }
  return decoded;
}

export function assertNumericId(rawId: string): string {
  const cleaned = stripTidalPrefix(rawId);
  if (!/^\d+$/.test(cleaned)) {
    throw new TidalPoolError("Invalid Tidal resource ID", 404, "not_found");
  }
  return cleaned;
}

export function normalizeQualityTier(
  raw?: string | null
): CascadeQualityTier {
  const val = (raw ?? "max").trim().toLowerCase();
  if (val === "low" || val === "96" || val === "min") {
    return "LOW";
  }
  if (
    val === "high" ||
    val === "320" ||
    val === "normal" ||
    val === "standard" ||
    val === "128"
  ) {
    return "HIGH";
  }
  if (val === "lossless" || val === "cd") {
    return "LOSSLESS";
  }
  return "HI_RES_LOSSLESS";
}

export function parseAtmosMode(raw?: string | null): AtmosMode {
  if (!raw) return "auto";
  const val = raw.trim().toLowerCase();
  if (
    val === "0" ||
    val === "false" ||
    val === "off" ||
    val === "never" ||
    val === "stereo"
  ) {
    return "off";
  }
  if (val === "1" || val === "true") {
    return "strict";
  }
  return "auto";
}

export function deriveCoverArt(uuid?: string | null): CoverArt | null {
  if (!uuid || typeof uuid !== "string") return null;
  const trimmed = uuid.trim();
  if (!trimmed) return null;
  const path = trimmed.replace(/-/g, "/");
  return {
    sm: `https://resources.tidal.com/images/${path}/320x320.jpg`,
    md: `https://resources.tidal.com/images/${path}/640x640.jpg`,
    lg: `https://resources.tidal.com/images/${path}/1280x1280.jpg`,
  };
}

function deriveArtistPicture(uuid?: string | null): CoverArt | null {
  if (!uuid || typeof uuid !== "string") return null;
  const trimmed = uuid.trim();
  if (!trimmed) return null;
  const path = trimmed.replace(/-/g, "/");
  return {
    sm: `https://resources.tidal.com/images/${path}/320x320.jpg`,
    md: `https://resources.tidal.com/images/${path}/480x480.jpg`,
    lg: `https://resources.tidal.com/images/${path}/750x750.jpg`,
  };
}

function parseYear(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})/.exec(dateStr.trim());
  if (!match) return null;
  const yr = Number.parseInt(match[1], 10);
  return Number.isFinite(yr) ? yr : null;
}

function inferTrackAudioQuality(item: RawTidalTrack): {
  info: AudioQualityInfo;
  isAtmos: boolean;
  audioModes: string[];
  format: string;
} {
  const tags = (item.mediaMetadata?.tags ?? []).map((t) =>
    t.trim().toUpperCase()
  );
  const audioModes =
    Array.isArray(item.audioModes) && item.audioModes.length > 0
      ? item.audioModes
      : ["STEREO"];
  const hasStereo = audioModes.some(
    (m) => m.trim().toUpperCase() === "STEREO"
  );
  const isAtmosOnly =
    audioModes.some((m) => m.trim().toUpperCase() === "DOLBY_ATMOS") &&
    !hasStereo;
  const rawQuality = (item.audioQuality ?? "").trim().toUpperCase();

  if (isAtmosOnly) {
    return {
      info: {
        tier: "DOLBY_ATMOS",
        bitDepth: null,
        sampleRate: 48000,
        codec: "eac3",
        label: "Dolby Atmos · E-AC-3 JOC",
      },
      isAtmos: true,
      audioModes,
      format: "m4a",
    };
  }

  if (
    tags.includes("HIRES_LOSSLESS") ||
    tags.includes("HI_RES_LOSSLESS") ||
    rawQuality === "HI_RES_LOSSLESS" ||
    rawQuality === "HI_RES"
  ) {
    return {
      info: {
        tier: "HI_RES_LOSSLESS",
        bitDepth: 24,
        sampleRate: 96000,
        codec: "flac",
        label: "Hi-Res · 24-bit / up to 192 kHz FLAC",
      },
      isAtmos: false,
      audioModes,
      format: "flac",
    };
  }

  if (tags.includes("LOSSLESS") || rawQuality === "LOSSLESS") {
    return {
      info: {
        tier: "LOSSLESS",
        bitDepth: 16,
        sampleRate: 44100,
        codec: "flac",
        label: "Lossless · 16-bit / 44.1 kHz FLAC",
      },
      isAtmos: false,
      audioModes,
      format: "flac",
    };
  }

  if (rawQuality === "HIGH") {
    return {
      info: {
        tier: "HIGH",
        bitDepth: null,
        sampleRate: 44100,
        codec: "aac",
        label: "High · 320 kbps AAC",
      },
      isAtmos: false,
      audioModes,
      format: "m4a",
    };
  }

  return {
    info: {
      tier: "LOW",
      bitDepth: null,
      sampleRate: 44100,
      codec: "aac",
      label: "Data Saver · 96 kbps AAC",
    },
    isAtmos: false,
    audioModes,
    format: "m4a",
  };
}

function buildTrackTitle(item: RawTidalTrack): string {
  const base = (item.title ?? "").trim();
  const version = (item.version ?? "").trim();
  if (!version) return base;
  if (base.toLowerCase().includes(version.toLowerCase())) return base;
  return `${base} (${version})`;
}

export function normalizeTrack(item: RawTidalTrack): NormalizedTrack {
  const id = item.id !== undefined ? String(item.id) : "";
  const title = buildTrackTitle(item);
  const artistList =
    Array.isArray(item.artists) && item.artists.length > 0
      ? item.artists
          .map((a) => (a.name ?? "").trim())
          .filter((name) => name.length > 0)
      : item.artist?.name
        ? [item.artist.name.trim()]
        : [];
  const artist = artistList.join(", ") || "Unknown Artist";
  const albumArtist =
    item.album?.artist?.name?.trim() ||
    item.artist?.name?.trim() ||
    artistList[0] ||
    "Unknown Artist";
  const releaseDate =
    item.album?.releaseDate?.trim() ||
    item.streamStartDate?.slice(0, 10) ||
    null;
  const coverArt = deriveCoverArt(item.album?.cover);
  const inferred = inferTrackAudioQuality(item);
  const mediaTags = Array.isArray(item.mediaMetadata?.tags)
    ? item.mediaMetadata.tags.filter((t): t is string => typeof t === "string")
    : [];
  const isFlac =
    inferred.info.tier === "HI_RES_LOSSLESS" ||
    inferred.info.tier === "LOSSLESS";

  return {
    id,
    title,
    artist,
    artists: artistList,
    album: item.album?.title?.trim() || "",
    albumId: item.album?.id !== undefined ? String(item.album.id) : undefined,
    albumArtist,
    trackNumber:
      typeof item.trackNumber === "number" ? item.trackNumber : null,
    discNumber:
      typeof item.volumeNumber === "number" ? item.volumeNumber : null,
    releaseDate,
    year: parseYear(releaseDate),
    duration: typeof item.duration === "number" ? item.duration : null,
    isrc: item.isrc?.trim() || null,
    explicit: Boolean(item.explicit),
    audioQuality: inferred.info,
    audioModes: inferred.audioModes,
    mediaMetadata: { tags: mediaTags },
    isFlac,
    coverArt,
    artworkURL: coverArt?.md ?? null,
    albumArtworkURL: coverArt?.lg ?? null,
    format: inferred.format,
  };
}

export function toBitChordSearchTrack(
  track: NormalizedTrack
): BitChordSearchTrack {
  const isAtmos = track.audioModes.includes("DOLBY_ATMOS");
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration ?? 0,
    artworkURL: track.artworkURL,
    albumArtworkURL: track.albumArtworkURL,
    format: track.format,
    audioQuality: isAtmos ? "DOLBY_ATMOS" : track.audioQuality.tier,
    audioMode: isAtmos ? "DOLBY_ATMOS" : "STEREO",
    audioModes: track.audioModes,
    atmos: isAtmos,
    isrc: track.isrc,
  };
}

export function normalizeAlbum(
  album: RawTidalAlbum,
  tracks?: NormalizedTrack[]
): NormalizedAlbum {
  const artistList =
    Array.isArray(album.artists) && album.artists.length > 0
      ? album.artists
          .map((a) => (a.name ?? "").trim())
          .filter((name) => name.length > 0)
      : album.artist?.name
        ? [album.artist.name.trim()]
        : [];
  const releaseDate = album.releaseDate?.trim() || null;
  const tags = album.mediaMetadata?.tags ?? [];
  const audioQuality =
    tags.includes("HIRES_LOSSLESS") || tags.includes("HI_RES_LOSSLESS")
      ? "HI_RES_LOSSLESS"
      : (album.audioQuality ?? "LOSSLESS");

  return {
    id: album.id !== undefined ? String(album.id) : "",
    title: album.title?.trim() || "",
    artists: artistList,
    albumArtist: album.artist?.name?.trim() || artistList[0] || "Unknown Artist",
    releaseDate,
    year: parseYear(releaseDate),
    numberOfTracks:
      typeof album.numberOfTracks === "number" ? album.numberOfTracks : null,
    numberOfVolumes:
      typeof album.numberOfVolumes === "number" ? album.numberOfVolumes : null,
    duration: typeof album.duration === "number" ? album.duration : null,
    explicit: Boolean(album.explicit),
    upc: album.upc?.trim() || null,
    copyright: album.copyright?.trim() || null,
    audioQuality,
    audioModes:
      Array.isArray(album.audioModes) && album.audioModes.length > 0
        ? album.audioModes
        : ["STEREO"],
    coverArt: deriveCoverArt(album.cover),
    ...(tracks ? { tracks } : {}),
  };
}

async function tidalGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>
): Promise<T> {
  return withTidalFailover<T>(
    async (ctx: TidalRequestContext) => {
      const url = new URL(`${TIDAL_API_BASE}${path}`);
      url.searchParams.set("countryCode", ctx.account.countryCode);
      if (params) {
        for (const [key, val] of Object.entries(params)) {
          if (val !== undefined && val !== "") {
            url.searchParams.set(key, String(val));
          }
        }
      }
      return fetch(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${ctx.accessToken}`,
          Accept: "application/json",
        },
        signal: ctx.signal,
        cache: "no-store",
      });
    },
    async (res) => (await res.json()) as T
  );
}

async function fetchTrackSearch(
  query: string,
  limit: number
): Promise<NormalizedTrack[]> {
  const data = await tidalGet<{ items?: RawTidalTrack[] }>("/search/tracks", {
    query,
    limit,
  });

  return (data.items ?? [])
    .map(normalizeTrack)
    .filter((t) => t.id.length > 0 && t.title.length > 0);
}

/**
 * Lightly normalizes whitespace for a direct Tidal search query while
 * preserving '-', '&', '(feat. ...)', and standard symbols.
 */
export function buildDirectSearchQuery(options: {
  query?: string;
  title?: string;
  artist?: string;
}): string {
  const title = options.title?.replace(/\s+/g, " ").trim() ?? "";
  const artist = options.artist?.replace(/\s+/g, " ").trim() ?? "";
  if (title || artist) {
    return [title, artist].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }
  return (options.query ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Reorders direct Tidal search candidates for metadata resolution without
 * disqualifying or dropping any results.
 * Prioritizes exact ISRC match (when provided) and closest duration within 30s.
 */
export function pickBestDirectCandidate<
  T extends { duration?: number | null; isrc?: string | null },
>(
  tracks: T[],
  options?: { durationSec?: number; isrc?: string }
): T[] {
  if (tracks.length <= 1) return tracks;

  const targetIsrc = options?.isrc?.trim().toUpperCase() || "";
  const targetDuration =
    typeof options?.durationSec === "number" && options.durationSec > 0
      ? options.durationSec
      : null;

  if (!targetIsrc && targetDuration === null) {
    return tracks;
  }

  return tracks
    .map((track, idx) => {
      const isrcMatch =
        targetIsrc.length > 0 &&
        typeof track.isrc === "string" &&
        track.isrc.trim().toUpperCase() === targetIsrc
          ? 1
          : 0;
      const hasDuration =
        targetDuration !== null &&
        typeof track.duration === "number" &&
        track.duration > 0;
      const diff = hasDuration
        ? Math.abs((track.duration as number) - (targetDuration as number))
        : Infinity;
      const withinBound = diff <= 30 ? 1 : 0;

      return { track, idx, isrcMatch, withinBound, diff };
    })
    .sort(
      (a, b) =>
        b.isrcMatch - a.isrcMatch ||
        b.withinBound - a.withinBound ||
        a.diff - b.diff ||
        a.idx - b.idx
    )
    .map((entry) => entry.track);
}

/**
 * Direct Standard Tidal Search:
 * - Free-text `q`: passes sanitized query directly to Tidal without scoring/disqualification.
 * - Metadata resolver (`title`, `artist`, `isrc`): queries ISRC first if provided,
 *   otherwise makes one direct `${title} ${artist}` call and orders by closest duration.
 */
export async function searchTracks(options: {
  query: string;
  limit?: number;
  title?: string;
  artist?: string;
  durationSec?: number;
  isrc?: string;
}): Promise<NormalizedTrack[]> {
  const limit = Math.min(50, Math.max(1, options.limit ?? 25));
  const cleanIsrc = options.isrc?.trim();

  if (cleanIsrc) {
    const isrcTracks = await fetchTrackSearch(cleanIsrc, limit);
    if (isrcTracks.length > 0) {
      return pickBestDirectCandidate(isrcTracks, {
        isrc: cleanIsrc,
        durationSec: options.durationSec,
      }).slice(0, limit);
    }
  }

  const hasStructuredTarget = Boolean(options.title || options.artist);
  const directQuery = buildDirectSearchQuery({
    query: options.query,
    title: options.title,
    artist: options.artist,
  });

  if (!directQuery) {
    return [];
  }

  const tracks = await fetchTrackSearch(directQuery, limit);

  if (hasStructuredTarget) {
    return pickBestDirectCandidate(tracks, {
      durationSec: options.durationSec,
      isrc: cleanIsrc,
    }).slice(0, limit);
  }

  return tracks.slice(0, limit);
}

export async function searchAlbums(options: {
  query: string;
  limit?: number;
}): Promise<NormalizedAlbum[]> {
  const limit = Math.min(50, Math.max(1, options.limit ?? 20));
  const data = await tidalGet<{ items?: RawTidalAlbum[] }>("/search/albums", {
    query: options.query,
    limit,
  });

  return (data.items ?? [])
    .map((item) => normalizeAlbum(item))
    .filter((a) => a.id.length > 0 && a.title.length > 0);
}

export async function getTrackById(id: string): Promise<NormalizedTrack> {
  const cleanId = assertNumericId(id);
  const raw = await tidalGet<RawTidalTrack>(`/tracks/${cleanId}`);
  return normalizeTrack(raw);
}

export async function getAlbumById(id: string): Promise<NormalizedAlbum> {
  const cleanId = assertNumericId(id);
  const [album, tracksRes] = await Promise.all([
    tidalGet<RawTidalAlbum>(`/albums/${cleanId}`),
    tidalGet<{ items?: RawTidalTrack[] }>(`/albums/${cleanId}/tracks`, {
      limit: 100,
    }),
  ]);

  const tracks = (tracksRes.items ?? []).map(normalizeTrack);
  return normalizeAlbum(album, tracks);
}

export async function getArtistById(id: string): Promise<NormalizedArtist> {
  const cleanId = assertNumericId(id);
  const [artist, topTracksRes, albumsRes] = await Promise.all([
    tidalGet<{
      id?: number | string;
      name?: string;
      picture?: string | null;
      popularity?: number;
      artistTypes?: string[];
    }>(`/artists/${cleanId}`),
    tidalGet<{ items?: RawTidalTrack[] }>(`/artists/${cleanId}/toptracks`, {
      limit: 20,
    }).catch(() => ({ items: [] })),
    tidalGet<{ items?: RawTidalAlbum[] }>(`/artists/${cleanId}/albums`, {
      limit: 20,
    }).catch(() => ({ items: [] })),
  ]);

  return {
    id: artist.id !== undefined ? String(artist.id) : cleanId,
    name: artist.name?.trim() || "Unknown Artist",
    picture: deriveArtistPicture(artist.picture),
    popularity:
      typeof artist.popularity === "number" ? artist.popularity : null,
    artistTypes: Array.isArray(artist.artistTypes) ? artist.artistTypes : [],
    topTracks: (topTracksRes.items ?? []).map(normalizeTrack),
    albums: (albumsRes.items ?? []).map((a) => normalizeAlbum(a)),
  };
}

export async function getPlaylistById(
  uuid: string
): Promise<NormalizedPlaylist> {
  const cleanUuid = stripTidalPrefix(uuid);
  if (!/^[0-9a-fA-F-]{8,}$/.test(cleanUuid)) {
    throw new TidalPoolError("Invalid Tidal playlist ID", 404, "not_found");
  }

  const [playlist, tracksRes] = await Promise.all([
    tidalGet<RawTidalPlaylist>(`/playlists/${cleanUuid}`),
    tidalGet<{ items?: RawTidalTrack[] }>(`/playlists/${cleanUuid}/tracks`, {
      limit: 100,
    }),
  ]);

  return {
    id: playlist.uuid || cleanUuid,
    title: playlist.title?.trim() || "",
    description: playlist.description?.trim() || null,
    creator: playlist.creator?.name?.trim() || null,
    numberOfTracks:
      typeof playlist.numberOfTracks === "number"
        ? playlist.numberOfTracks
        : null,
    duration:
      typeof playlist.duration === "number" ? playlist.duration : null,
    lastUpdated: playlist.lastUpdated?.trim() || null,
    coverArt: deriveCoverArt(playlist.squareImage || playlist.image),
    tracks: (tracksRes.items ?? []).map(normalizeTrack),
  };
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function mapCodecAndContainer(
  rawCodec: string,
  mimeType?: string
): { codec: string; container: string } {
  const lower = rawCodec.toLowerCase();
  const mime = (mimeType ?? "").toLowerCase();

  if (lower.includes("flac") || mime.includes("flac")) {
    return { codec: "flac", container: "flac" };
  }
  if (lower.includes("ec-3") || lower.includes("eac3")) {
    return { codec: "eac3-joc", container: "m4a" };
  }
  if (lower.includes("ac-4") || lower.includes("ac4")) {
    return { codec: "ac4", container: "m4a" };
  }
  return { codec: "aac", container: "m4a" };
}

function formatQualityLabel(params: {
  isAtmos: boolean;
  codec: string;
  bitDepth: number | null;
  sampleRate: number | null;
  audioQuality: string;
}): string {
  if (params.isAtmos) {
    return "Dolby Atmos · E-AC-3 JOC";
  }
  if (params.codec === "flac") {
    const bits = params.bitDepth ?? (params.audioQuality === "HI_RES_LOSSLESS" ? 24 : 16);
    const rateKhz = params.sampleRate
      ? Number((params.sampleRate / 1000).toFixed(1))
      : 44.1;
    const prefix = bits >= 24 ? "Hi-Res" : "Lossless";
    return `${prefix} · ${bits}-bit / ${rateKhz} kHz`;
  }
  if (params.audioQuality === "HIGH") {
    return "High · 320 kbps AAC";
  }
  return "Low · 96 kbps AAC";
}

function estimateBitrate(
  codec: string,
  audioQuality: string
): number | null {
  if (codec === "flac") return null;
  if (codec === "eac3-joc") return 768_000;
  if (codec === "ac4") return 448_000;
  if (audioQuality === "HIGH") return 320_000;
  if (audioQuality === "LOW") return 96_000;
  return null;
}

export function formatStreamDescription(params: {
  source?: "primary" | "failover";
  upstreamLabel?: string;
  codec: string;
  bitDepth?: number | null;
  sampleRate?: number | null;
  audioQuality?: string;
  isAtmos?: boolean;
}): string {
  const codecLower = params.codec.toLowerCase();
  let formatDetail: string;

  if (params.isAtmos) {
    formatDetail = "Dolby Atmos";
  } else if (codecLower === "flac") {
    const bits =
      params.bitDepth ?? (params.audioQuality === "HI_RES_LOSSLESS" ? 24 : 16);
    const rateKhz = params.sampleRate
      ? Number((params.sampleRate / 1000).toFixed(1))
      : 44.1;
    formatDetail = `FLAC ${bits}-bit/${rateKhz}kHz`;
  } else if (codecLower === "aac" || codecLower === "m4a") {
    formatDetail = "AAC";
  } else {
    formatDetail = params.codec.toUpperCase() || "AUDIO";
  }

  if (params.source === "failover" && params.upstreamLabel) {
    return `Failover: ${params.upstreamLabel} | ${formatDetail}`;
  }

  return `Primary: Tidal Direct | ${formatDetail}`;
}

function parseMpdMetadata(xml: string): {
  codec: string;
  container: string;
  sampleRate: number | null;
  hasSegmentTemplate: boolean;
  baseUrls: string[];
} {
  const codecMatches = Array.from(
    xml.matchAll(/\bcodecs\s*=\s*["']([^"']+)["']/gi)
  )
    .map((m) => m[1].trim())
    .filter(Boolean);
  const selectedCodec =
    codecMatches.find((c) => c.toLowerCase().includes("flac")) ??
    codecMatches[0] ??
    "";
  const sampleRateMatch = /audioSamplingRate\s*=\s*["'](\d+)["']/i.exec(xml);
  const hasSegmentTemplate = /<SegmentTemplate\b/i.test(xml);

  const baseUrls: string[] = [];
  const baseUrlRegex = /<BaseURL[^>]*>([^<]+)<\/BaseURL>/gi;
  let match: RegExpExecArray | null;
  while ((match = baseUrlRegex.exec(xml)) !== null) {
    const decoded = decodeXmlEntities(match[1].trim());
    if (decoded.startsWith("http://") || decoded.startsWith("https://")) {
      baseUrls.push(decoded);
    }
  }

  const mapped = mapCodecAndContainer(selectedCodec);
  const sampleRate = sampleRateMatch
    ? Number.parseInt(sampleRateMatch[1], 10)
    : null;

  return {
    codec: mapped.codec,
    container: mapped.container,
    sampleRate: Number.isFinite(sampleRate) ? sampleRate : null,
    hasSegmentTemplate,
    baseUrls,
  };
}

async function fetchPlaybackInfoOnce(
  trackId: string,
  audioQuality: CascadeQualityTier
): Promise<RawPlaybackInfo> {
  const queryParams = {
    playbackmode: "STREAM",
    assetpresentation: "FULL",
    audioquality: audioQuality,
  };

  try {
    return await tidalGet<RawPlaybackInfo>(
      `/tracks/${trackId}/playbackinfopostpaywall`,
      queryParams
    );
  } catch (err) {
    if (err instanceof TidalPoolError && err.status === 404) {
      return await tidalGet<RawPlaybackInfo>(
        `/tracks/${trackId}/playbackinfo`,
        queryParams
      );
    }
    throw err;
  }
}

function resolveReturnedQualityTier(
  rawQuality: string | undefined,
  fallbackTier: CascadeQualityTier
): CascadeQualityTier {
  const upper = (rawQuality ?? "").trim().toUpperCase();
  if (
    upper === "HI_RES_LOSSLESS" ||
    upper === "LOSSLESS" ||
    upper === "HIGH" ||
    upper === "LOW"
  ) {
    return upper;
  }
  return fallbackTier;
}

async function resolvePlaybackInfo(options: {
  trackId: string;
  requestedQuality: string;
  atmosMode: AtmosMode;
}): Promise<{
  playback: RawPlaybackInfo;
  effectiveQuality: CascadeQualityTier;
  isAtmos: boolean;
}> {
  const { trackId, requestedQuality } = options;
  const normalizedTier = normalizeQualityTier(requestedQuality);
  const plan = TIDAL_QUALITY_PLANS[normalizedTier];
  let lastNotFound: TidalPoolError | null = null;

  for (const tier of plan) {
    try {
      const playback = await fetchPlaybackInfoOnce(trackId, tier);
      if (!playback.manifest) {
        continue;
      }

      const effectiveQuality = resolveReturnedQualityTier(
        playback.audioQuality,
        tier
      );
      const isAtmos =
        (playback.audioMode ?? "").trim().toUpperCase() === "DOLBY_ATMOS";

      return {
        playback,
        effectiveQuality,
        isAtmos,
      };
    } catch (err) {
      if (err instanceof TidalPoolError && err.status === 404) {
        lastNotFound = err;
        continue;
      }
      throw err;
    }
  }

  throw (
    lastNotFound ??
    new TidalPoolError("Audio stream not available for this track", 404, "not_found")
  );
}

/**
 * Resolves a zero-proxy AddonStream for BitChord and the Web UI using the
 * Best-Available Quality Cascade (HI_RES_LOSSLESS -> LOSSLESS -> HIGH -> LOW).
 */
export async function resolveStream(options: {
  id: string;
  baseUrl: string;
  quality?: string | null;
  atmos?: string | null;
}): Promise<AddonStream> {
  const cleanId = assertNumericId(options.id);
  const requestedQuality = options.quality ?? "max";
  const atmosMode = parseAtmosMode(options.atmos);

  const { playback, effectiveQuality, isAtmos } = await resolvePlaybackInfo({
    trackId: cleanId,
    requestedQuality,
    atmosMode,
  });

  if (!playback.manifest) {
    throw new TidalPoolError("Audio stream not available for this track", 404, "not_found");
  }

  const decoded = Buffer.from(playback.manifest, "base64").toString("utf8").trim();
  const mime = (playback.manifestMimeType ?? "").toLowerCase();
  const expiresAt = new Date(Date.now() + 3_600_000).toISOString();

  // Case 2: MPEG-DASH XML
  if (mime === "application/dash+xml" || decoded.startsWith("<")) {
    const mpdInfo = parseMpdMetadata(decoded);
    const isFlac = mpdInfo.codec === "flac";
    const bitDepth = isFlac
      ? typeof playback.bitDepth === "number"
        ? playback.bitDepth
        : effectiveQuality === "HI_RES_LOSSLESS"
          ? 24
          : 16
      : null;
    const sampleRate =
      typeof playback.sampleRate === "number"
        ? playback.sampleRate
        : mpdInfo.sampleRate;
    const mimeType =
      mpdInfo.container === "flac" ? "audio/flac" : "audio/mp4";
    const description = formatStreamDescription({
      source: "primary",
      codec: mpdInfo.codec,
      bitDepth,
      sampleRate,
      audioQuality: effectiveQuality,
      isAtmos,
    });

    // Subcase 2a: Single-file MPD (no SegmentTemplate and exactly 1 BaseURL)
    if (!mpdInfo.hasSegmentTemplate && mpdInfo.baseUrls.length === 1) {
      return {
        url: mpdInfo.baseUrls[0],
        format: mpdInfo.container,
        quality: formatQualityLabel({
          isAtmos,
          codec: mpdInfo.codec,
          bitDepth,
          sampleRate,
          audioQuality: effectiveQuality,
        }),
        description,
        mimeType,
        codec: mpdInfo.codec,
        container: mpdInfo.container,
        manifest: "none",
        encrypted: false,
        sampleRate,
        bitDepth,
        bitrate: estimateBitrate(mpdInfo.codec, effectiveQuality),
        isAtmos,
        audioMode: isAtmos ? "DOLBY_ATMOS" : "STEREO",
        expiresAt,
      };
    }

    // Subcase 2b: Segmented MPEG-DASH -> stateless /dash/[id].mpd endpoint
    const dashUrl = new URL(
      `${options.baseUrl.replace(/\/+$/, "")}/dash/${encodeURIComponent(cleanId)}.mpd`
    );
    dashUrl.searchParams.set("quality", normalizeQualityTier(requestedQuality));

    return {
      url: dashUrl.toString(),
      format: mpdInfo.container,
      quality: formatQualityLabel({
        isAtmos,
        codec: mpdInfo.codec,
        bitDepth,
        sampleRate,
        audioQuality: effectiveQuality,
      }),
      description,
      mimeType,
      codec: mpdInfo.codec,
      container: mpdInfo.container,
      manifest: "dash",
      encrypted: false,
      sampleRate,
      bitDepth,
      bitrate: estimateBitrate(mpdInfo.codec, effectiveQuality),
      isAtmos,
      audioMode: isAtmos ? "DOLBY_ATMOS" : "STEREO",
      expiresAt,
    };
  }

  // Case 1: BTS JSON (application/vnd.tidal.bts)
  let bts: {
    mimeType?: string;
    codecs?: string;
    encryptionType?: string;
    urls?: string[];
  };

  try {
    bts = JSON.parse(decoded) as typeof bts;
  } catch {
    throw new TidalPoolError("Failed to parse Tidal BTS manifest", 502, "tidal_unavailable");
  }

  if (bts.encryptionType && bts.encryptionType !== "NONE") {
    throw new TidalPoolError(
      `Encrypted stream (${bts.encryptionType}) is not supported`,
      403,
      "encrypted_stream"
    );
  }

  const directUrl = bts.urls?.find(
    (u) => typeof u === "string" && /^https?:\/\//i.test(u)
  );
  if (!directUrl) {
    throw new TidalPoolError("BTS manifest contains no direct CDN URL", 404, "not_found");
  }

  const { codec, container } = mapCodecAndContainer(
    bts.codecs ?? "",
    bts.mimeType
  );
  const isFlac = codec === "flac";
  const bitDepth = isFlac
    ? typeof playback.bitDepth === "number"
      ? playback.bitDepth
      : 16
    : null;
  const sampleRate =
    typeof playback.sampleRate === "number"
      ? playback.sampleRate
      : isFlac
        ? 44100
        : null;
  const mimeType =
    bts.mimeType?.trim() ||
    (container === "flac" ? "audio/flac" : "audio/mp4");

  return {
    url: directUrl,
    format: container,
    quality: formatQualityLabel({
      isAtmos,
      codec,
      bitDepth,
      sampleRate,
      audioQuality: effectiveQuality,
    }),
    description: formatStreamDescription({
      source: "primary",
      codec,
      bitDepth,
      sampleRate,
      audioQuality: effectiveQuality,
      isAtmos,
    }),
    mimeType,
    codec,
    container,
    manifest: "none",
    encrypted: false,
    sampleRate,
    bitDepth,
    bitrate: estimateBitrate(codec, effectiveQuality),
    isAtmos,
    audioMode: isAtmos ? "DOLBY_ATMOS" : "STEREO",
    expiresAt,
  };
}

/**
 * Resolves the raw MPEG-DASH MPD XML for stateless /dash/[id].mpd serving.
 */
export async function resolveDashMpdXml(options: {
  id: string;
  quality?: string | null;
  atmos?: string | null;
}): Promise<string> {
  const cleanId = assertNumericId(options.id);
  const atmosMode = parseAtmosMode(options.atmos);

  const { playback } = await resolvePlaybackInfo({
    trackId: cleanId,
    requestedQuality: options.quality ?? "HI_RES_LOSSLESS",
    atmosMode,
  });

  if (!playback.manifest) {
    throw new TidalPoolError("MPD manifest unavailable", 404, "not_found");
  }

  const decoded = Buffer.from(playback.manifest, "base64").toString("utf8").trim();
  if (!decoded.startsWith("<")) {
    throw new TidalPoolError(
      "Requested quality returned a direct BTS stream rather than MPEG-DASH MPD",
      404,
      "not_found"
    );
  }

  return decoded;
}

export function buildSafeFilename(
  track: NormalizedTrack,
  container: string
): string {
  const primaryArtist = track.artists[0] || track.artist || "Unknown Artist";
  const rawBase = `${primaryArtist} - ${track.title || `Track ${track.id}`}`;
  const sanitized = rawBase
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "");

  const ext = container === "flac" ? "flac" : "m4a";
  return `${sanitized || `tidal-${track.id}`}.${ext}`;
}
