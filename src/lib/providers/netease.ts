const NETEASE_PUBLIC_BASE = "https://music.163.com";
const NETEASE_TIMEOUT_MS = 2_500;
const NETEASE_STREAM_BUDGET_MS = 3_000;
const NETEASE_HEALTH_TIMEOUT_MS = 3_000;

const NETEASE_DIRECT_HEADERS: Record<string, string> = {
  "X-Real-IP": "211.161.244.70",
  Referer: "https://music.163.com",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json",
};

export type NetEaseQualityLevel = "lossless" | "exhigh" | "higher" | "standard";

export const NETEASE_QUALITY_ORDER: readonly NetEaseQualityLevel[] = [
  "lossless",
  "exhigh",
  "higher",
  "standard",
];

export type NetEaseHealthStatus = "healthy" | "degraded" | "offline";
export type NetEaseMode = "direct" | "custom-api";

export interface NetEaseHealthProbe {
  status: NetEaseHealthStatus;
  latencyMs: number;
  mode: NetEaseMode;
  detail: string;
}

export interface NetEaseCoverArt {
  sm: string;
  md: string;
  lg: string;
}

export interface NetEaseNormalizedTrack {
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
  audioQuality: {
    tier: "LOW" | "HIGH" | "LOSSLESS" | "HI_RES_LOSSLESS" | "DOLBY_ATMOS";
    bitDepth: number | null;
    sampleRate: number | null;
    codec: string;
    label: string;
  };
  audioModes: string[];
  coverArt: NetEaseCoverArt | null;
  artworkURL: string | null;
  albumArtworkURL: string | null;
  format: string;
}

export interface NetEaseBitChordSearchTrack {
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

export interface NetEaseAddonStream {
  url: string;
  format: string;
  quality: string;
  codec: string;
  container: string;
  manifest: "none";
  encrypted: false;
  sampleRate: number | null;
  bitDepth: number | null;
  bitrate: number | null;
  isAtmos: false;
  audioMode: "STEREO";
  expiresAt: string;
}

export interface RawNetEaseArtist {
  id?: number | string;
  name?: string;
}

export interface RawNetEaseAlbum {
  id?: number | string;
  name?: string;
  picUrl?: string | null;
  publishTime?: number | null;
}

export interface RawNetEasePrivilege {
  fee?: number;
  payed?: number;
  pl?: number;
  dl?: number;
  fl?: number;
  st?: number;
  maxbr?: number;
  maxBrLevel?: string;
  freeTrialPrivilege?: {
    resConsumable?: boolean;
    userConsumable?: boolean;
    cannotListenReason?: number | string | null;
  } | null;
}

export interface RawNetEaseSong {
  id?: number | string;
  name?: string;
  fee?: number;
  dt?: number;
  duration?: number;
  no?: number;
  cd?: string | number;
  publishTime?: number | null;
  ar?: RawNetEaseArtist[];
  artists?: RawNetEaseArtist[];
  al?: RawNetEaseAlbum;
  album?: RawNetEaseAlbum;
  privilege?: RawNetEasePrivilege;
}

export interface RawNetEaseStreamItem {
  id?: number | string;
  url?: string | null;
  br?: number | null;
  size?: number | null;
  code?: number;
  type?: string | null;
  encodeType?: string | null;
  level?: string | null;
  fee?: number;
  payed?: number;
  time?: number | null;
  freeTrialInfo?: unknown;
  freeTrialPrivilege?: {
    resConsumable?: boolean;
    userConsumable?: boolean;
    cannotListenReason?: number | string | null;
  } | null;
  freeTimeTrialPrivilege?: {
    resConsumable?: boolean;
    userConsumable?: boolean;
    remainTime?: number;
  } | null;
}

export class NetEaseProviderError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = "netease_unavailable") {
    super(message);
    this.name = "NetEaseProviderError";
    this.status = status;
    this.code = code;
  }
}

export interface NetEaseClientOptions {
  apiUrl?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function resolveNetEaseApiUrl(override?: string | null): string | null {
  const raw = (override ?? process.env.NETEASE_API_URL ?? "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function stripNetEasePrefix(rawId: string): string {
  const decoded = decodeURIComponent(rawId).trim();
  if (decoded.toLowerCase().startsWith("netease:")) {
    return decoded.slice(8).trim();
  }
  return decoded;
}

export function assertNetEaseTrackId(rawId: string): string {
  const cleanId = stripNetEasePrefix(rawId);
  if (!/^\d+$/.test(cleanId)) {
    throw new NetEaseProviderError("Invalid NetEase track ID", 404, "not_found");
  }
  return cleanId;
}

export function getQualityFallbackOrder(
  requestedQuality?: string | null
): NetEaseQualityLevel[] {
  const val = (requestedQuality ?? "lossless").trim().toLowerCase();
  if (val === "exhigh" || val === "high" || val === "320") {
    return ["exhigh", "higher", "standard"];
  }
  if (val === "higher" || val === "192") {
    return ["higher", "standard"];
  }
  if (val === "standard" || val === "low" || val === "128" || val === "min") {
    return ["standard"];
  }
  return ["lossless", "exhigh", "higher", "standard"];
}

/**
 * Filters out VIP-only, paid-album, copyright-blocked, or preview-only songs
 * from NetEase search results.
 */
export function isNonVipSearchSong(song: RawNetEaseSong): boolean {
  if (!song || song.id === undefined || song.id === null || !song.name?.trim()) {
    return false;
  }

  const privilege = song.privilege;
  if (privilege && typeof privilege.st === "number" && privilege.st < 0) {
    return false;
  }

  if (privilege?.freeTrialPrivilege?.cannotListenReason != null) {
    return false;
  }

  const fee = typeof song.fee === "number" ? song.fee : privilege?.fee;

  if (fee === 1) {
    const hasFullPrivilege =
      privilege?.payed === 1 ||
      (typeof privilege?.pl === "number" &&
        privilege.pl > 0 &&
        privilege.fee !== 1 &&
        privilege.freeTrialPrivilege?.resConsumable !== true);
    if (!hasFullPrivilege) {
      return false;
    }
  }

  if (fee === 4 && privilege?.payed !== 1) {
    return false;
  }

  if (
    privilege &&
    privilege.pl === 0 &&
    privilege.dl === 0 &&
    privilege.payed !== 1
  ) {
    return false;
  }

  return true;
}

/**
 * Strict Non-VIP stream item guard.
 * Rejects empty/null URLs, freeTrialInfo != null, preview-only durations,
 * and fee === 1 items without a verified full non-trial URL.
 */
export function isPlayableNonVipStreamItem(
  item: RawNetEaseStreamItem | null | undefined,
  expectedDurationMs?: number | null
): item is RawNetEaseStreamItem & { url: string } {
  if (!item) return false;
  if (typeof item.url !== "string") return false;
  const trimmedUrl = item.url.trim();
  if (!trimmedUrl || !/^https?:\/\//i.test(trimmedUrl)) {
    return false;
  }

  if (item.freeTrialInfo != null) {
    return false;
  }

  if (typeof item.code === "number" && item.code !== 200) {
    return false;
  }

  if (item.freeTrialPrivilege?.cannotListenReason != null) {
    return false;
  }

  if (item.freeTrialPrivilege?.resConsumable === false) {
    return false;
  }

  // Reject short trial/preview clips (NetEase trials are typically 30s = 30000ms)
  if (typeof item.time === "number" && item.time > 0) {
    if (
      expectedDurationMs &&
      expectedDurationMs > 60_000 &&
      item.time < expectedDurationMs * 0.7
    ) {
      return false;
    }
    if (!expectedDurationMs && item.time <= 45_000 && item.fee === 1) {
      return false;
    }
  }

  if (item.fee === 1) {
    const confirmedFull =
      item.payed === 1 ||
      (typeof item.time === "number" &&
        item.time > 45_000 &&
        (!expectedDurationMs || item.time >= expectedDurationMs * 0.7));
    if (!confirmedFull) {
      return false;
    }
  }

  return true;
}

function buildNetEaseCoverArt(picUrl?: string | null): NetEaseCoverArt | null {
  const raw = picUrl?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  const httpsUrl = raw.replace(/^http:\/\//i, "https://");
  return {
    sm: `${httpsUrl}?param=160y160`,
    md: `${httpsUrl}?param=320y320`,
    lg: `${httpsUrl}?param=640y640`,
  };
}

function parsePublishYear(publishTime?: number | null): {
  releaseDate: string | null;
  year: number | null;
} {
  if (typeof publishTime !== "number" || publishTime <= 0) {
    return { releaseDate: null, year: null };
  }
  const date = new Date(publishTime);
  if (Number.isNaN(date.getTime())) {
    return { releaseDate: null, year: null };
  }
  const iso = date.toISOString().slice(0, 10);
  return { releaseDate: iso, year: date.getUTCFullYear() };
}

export function normalizeNetEaseTrack(
  song: RawNetEaseSong
): NetEaseNormalizedTrack {
  const id = song.id !== undefined && song.id !== null ? String(song.id) : "";
  const rawArtists = Array.isArray(song.ar)
    ? song.ar
    : Array.isArray(song.artists)
      ? song.artists
      : [];
  const artists = rawArtists
    .map((a) => (a.name ?? "").trim())
    .filter((name) => name.length > 0);
  const artist = artists.join(", ") || "Unknown Artist";
  const albumObj = song.al ?? song.album;
  const albumTitle = albumObj?.name?.trim() || "Unknown Album";
  const coverArt = buildNetEaseCoverArt(albumObj?.picUrl);

  const durationMs =
    typeof song.dt === "number"
      ? song.dt
      : typeof song.duration === "number"
        ? song.duration
        : null;
  const durationSeconds =
    durationMs !== null && durationMs > 0 ? Math.round(durationMs / 1000) : null;

  const { releaseDate, year } = parsePublishYear(
    song.publishTime ?? albumObj?.publishTime
  );

  const maxBr = song.privilege?.maxbr ?? 320_000;
  const maxBrLevel = song.privilege?.maxBrLevel?.toLowerCase();
  const isLossless =
    maxBr >= 700_000 || maxBrLevel === "lossless" || maxBrLevel === "hires";

  return {
    id,
    title: song.name?.trim() || "",
    artist,
    artists,
    album: albumTitle,
    albumId:
      albumObj?.id !== undefined && albumObj?.id !== null
        ? String(albumObj.id)
        : undefined,
    albumArtist: artists[0] || "Unknown Artist",
    trackNumber: typeof song.no === "number" ? song.no : null,
    discNumber:
      typeof song.cd === "number"
        ? song.cd
        : typeof song.cd === "string" && /^\d+$/.test(song.cd)
          ? Number.parseInt(song.cd, 10)
          : null,
    releaseDate,
    year,
    duration: durationSeconds,
    isrc: null,
    explicit: false,
    audioQuality: isLossless
      ? {
          tier: "LOSSLESS",
          bitDepth: 16,
          sampleRate: 44_100,
          codec: "flac",
          label: "NetEase Non-VIP | FLAC",
        }
      : {
          tier: "HIGH",
          bitDepth: null,
          sampleRate: 44_100,
          codec: "mp3",
          label: "NetEase Non-VIP | MP3 320kbps",
        },
    audioModes: ["STEREO"],
    coverArt,
    artworkURL: coverArt?.md ?? null,
    albumArtworkURL: coverArt?.lg ?? null,
    format: isLossless ? "flac" : "mp3",
  };
}

export function toNetEaseBitChordSearchTrack(
  track: NetEaseNormalizedTrack
): NetEaseBitChordSearchTrack {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration ?? 0,
    artworkURL: track.artworkURL,
    albumArtworkURL: track.albumArtworkURL,
    format: track.format,
    audioQuality: track.audioQuality.tier,
    audioMode: "STEREO",
    audioModes: ["STEREO"],
    atmos: false,
    isrc: null,
  };
}

async function fetchNetEaseJson<T>(
  url: string,
  init: RequestInit,
  options?: NetEaseClientOptions
): Promise<T> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? NETEASE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      throw new NetEaseProviderError(
        `NetEase upstream returned HTTP ${res.status}`,
        res.status >= 500 ? 502 : res.status,
        "netease_http_error"
      );
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof NetEaseProviderError) {
      throw err;
    }
    if (
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError")
    ) {
      throw new NetEaseProviderError(
        `NetEase request timed out after ${timeoutMs}ms`,
        504,
        "upstream_timeout"
      );
    }
    throw new NetEaseProviderError(
      err instanceof Error ? err.message : "Failed to reach NetEase upstream",
      502,
      "netease_unavailable"
    );
  } finally {
    clearTimeout(timer);
  }
}

function buildSearchQuery(
  query: string,
  title?: string,
  artist?: string
): string {
  const cleaned = query.trim();
  if (cleaned) return cleaned;
  return [title?.trim(), artist?.trim()].filter(Boolean).join(" ");
}

export async function searchNetEaseTracks(
  params: {
    query: string;
    limit?: number;
    title?: string;
    artist?: string;
  },
  options?: NetEaseClientOptions
): Promise<NetEaseNormalizedTrack[]> {
  const q = buildSearchQuery(params.query, params.title, params.artist);
  if (!q) return [];

  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const apiUrl = resolveNetEaseApiUrl(options?.apiUrl);

  interface CloudSearchPayload {
    code?: number;
    result?: {
      songs?: RawNetEaseSong[];
    };
  }

  let data: CloudSearchPayload;
  if (apiUrl) {
    const url = `${apiUrl}/cloudsearch?keywords=${encodeURIComponent(
      q
    )}&type=1&limit=${limit}`;
    data = await fetchNetEaseJson<CloudSearchPayload>(
      url,
      { method: "GET", headers: { Accept: "application/json" } },
      options
    );
  } else {
    const body = new URLSearchParams({
      s: q,
      type: "1",
      limit: String(limit),
      offset: "0",
      total: "true",
    });
    data = await fetchNetEaseJson<CloudSearchPayload>(
      `${NETEASE_PUBLIC_BASE}/api/cloudsearch/pc`,
      {
        method: "POST",
        headers: {
          ...NETEASE_DIRECT_HEADERS,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
      },
      options
    );
  }

  const songs = Array.isArray(data.result?.songs) ? data.result.songs : [];
  return songs
    .filter(isNonVipSearchSong)
    .map(normalizeNetEaseTrack)
    .filter((t) => t.id.length > 0 && t.title.length > 0);
}

export async function searchNetEaseBitChordTracks(
  params: {
    query: string;
    limit?: number;
    title?: string;
    artist?: string;
  },
  options?: NetEaseClientOptions
): Promise<NetEaseBitChordSearchTrack[]> {
  const tracks = await searchNetEaseTracks(params, options);
  return tracks.map(toNetEaseBitChordSearchTrack);
}

export async function getNetEaseTrackById(
  rawId: string,
  options?: NetEaseClientOptions
): Promise<NetEaseNormalizedTrack> {
  const id = assertNetEaseTrackId(rawId);
  const apiUrl = resolveNetEaseApiUrl(options?.apiUrl);

  interface SongDetailPayload {
    code?: number;
    songs?: RawNetEaseSong[];
  }

  const url = apiUrl
    ? `${apiUrl}/song/detail?ids=${encodeURIComponent(id)}`
    : `${NETEASE_PUBLIC_BASE}/api/song/detail?ids=[${encodeURIComponent(id)}]`;

  const data = await fetchNetEaseJson<SongDetailPayload>(
    url,
    {
      method: "GET",
      headers: apiUrl
        ? { Accept: "application/json" }
        : NETEASE_DIRECT_HEADERS,
    },
    options
  );

  const song = data.songs?.[0];
  if (!song) {
    throw new NetEaseProviderError("NetEase track not found", 404, "not_found");
  }

  return normalizeNetEaseTrack(song);
}

function buildStreamDescriptor(
  requestedLevel: NetEaseQualityLevel,
  item: RawNetEaseStreamItem & { url: string }
): NetEaseAddonStream {
  const rawType = (item.type ?? item.encodeType ?? "").trim().toLowerCase();
  const rawLevel = (item.level ?? "").trim().toLowerCase();
  const br = typeof item.br === "number" ? item.br : 0;

  let codec = "mp3";
  let container = "mp3";
  let labelDetail = "MP3 128kbps";
  let bitDepth: number | null = null;
  let sampleRate: number | null = 44_100;
  let bitrate: number | null = br > 0 ? br : 128_000;

  if (
    rawType === "flac" ||
    rawLevel === "lossless" ||
    rawLevel === "hires" ||
    (requestedLevel === "lossless" && !rawType)
  ) {
    codec = "flac";
    container = "flac";
    labelDetail = "FLAC";
    bitDepth = 16;
    sampleRate = 44_100;
    bitrate = null;
  } else if (
    rawLevel === "exhigh" ||
    br >= 280_000 ||
    (requestedLevel === "exhigh" && !rawLevel && br === 0)
  ) {
    codec = rawType === "aac" ? "aac" : "mp3";
    container = codec === "aac" ? "m4a" : "mp3";
    labelDetail = codec === "aac" ? "AAC 320kbps" : "MP3 320kbps";
    bitrate = br > 0 ? br : 320_000;
  } else if (
    rawLevel === "higher" ||
    br >= 170_000 ||
    (requestedLevel === "higher" && !rawLevel && br === 0)
  ) {
    codec = rawType === "aac" ? "aac" : "mp3";
    container = codec === "aac" ? "m4a" : "mp3";
    labelDetail = codec === "aac" ? "AAC 192kbps" : "MP3 192kbps";
    bitrate = br > 0 ? br : 192_000;
  } else {
    codec = rawType === "aac" ? "aac" : "mp3";
    container = codec === "aac" ? "m4a" : "mp3";
    labelDetail = codec === "aac" ? "AAC 128kbps" : "MP3 128kbps";
    bitrate = br > 0 ? br : 128_000;
  }

  return {
    url: item.url.trim(),
    format: container,
    quality: `NetEase Non-VIP | ${labelDetail}`,
    codec,
    container,
    manifest: "none",
    encrypted: false,
    sampleRate,
    bitDepth,
    bitrate,
    isAtmos: false,
    audioMode: "STEREO",
    expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
  };
}

async function fetchSongUrlForLevel(
  id: string,
  level: NetEaseQualityLevel,
  options?: NetEaseClientOptions
): Promise<RawNetEaseStreamItem | null> {
  const apiUrl = resolveNetEaseApiUrl(options?.apiUrl);

  interface SongUrlPayload {
    code?: number;
    data?: RawNetEaseStreamItem[];
  }

  let payload: SongUrlPayload;
  if (apiUrl) {
    const url = `${apiUrl}/song/url/v1?id=${encodeURIComponent(
      id
    )}&level=${encodeURIComponent(level)}`;
    payload = await fetchNetEaseJson<SongUrlPayload>(
      url,
      { method: "GET", headers: { Accept: "application/json" } },
      options
    );
  } else {
    const body = new URLSearchParams({
      ids: `[${id}]`,
      level,
      encodeType: "flac",
    });
    payload = await fetchNetEaseJson<SongUrlPayload>(
      `${NETEASE_PUBLIC_BASE}/api/song/enhance/player/url/v1`,
      {
        method: "POST",
        headers: {
          ...NETEASE_DIRECT_HEADERS,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
      },
      options
    );
  }

  return Array.isArray(payload.data) ? (payload.data[0] ?? null) : null;
}

/**
 * Resolves a zero-proxy direct CDN NetEase Non-VIP stream.
 * Requests qualities in order: lossless -> exhigh -> higher -> standard.
 */
export async function resolveNetEaseStream(
  params: {
    id: string;
    quality?: string | null;
    expectedDurationMs?: number | null;
  },
  options?: NetEaseClientOptions
): Promise<NetEaseAddonStream> {
  const id = assertNetEaseTrackId(params.id);
  const levels = getQualityFallbackOrder(params.quality);
  const startedAt = Date.now();

  for (const level of levels) {
    if (Date.now() - startedAt >= NETEASE_STREAM_BUDGET_MS) {
      throw new NetEaseProviderError(
        "NetEase stream resolution exceeded latency budget",
        404,
        "not_found"
      );
    }
    const item = await fetchSongUrlForLevel(id, level, options);
    if (isPlayableNonVipStreamItem(item, params.expectedDurationMs)) {
      return buildStreamDescriptor(level, item);
    }
  }

  throw new NetEaseProviderError(
    "No playable Non-VIP stream available for this track (VIP/trial tracks are excluded)",
    404,
    "non_vip_unavailable"
  );
}

/**
 * Lightweight 3-second health probe for NetEase Non-VIP lane.
 * Never exposes NETEASE_API_URL in the returned payload.
 */
export async function probeNetEaseHealth(
  options?: NetEaseClientOptions
): Promise<NetEaseHealthProbe> {
  const startedAt = Date.now();
  const apiUrl = resolveNetEaseApiUrl(options?.apiUrl);
  const mode: NetEaseMode = apiUrl ? "custom-api" : "direct";
  const timeoutMs = options?.timeoutMs ?? NETEASE_HEALTH_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res: Response;
    if (apiUrl) {
      res = await fetchFn(
        `${apiUrl}/cloudsearch?keywords=test&type=1&limit=1`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
          cache: "no-store",
        }
      );
    } else {
      const body = new URLSearchParams({
        s: "test",
        type: "1",
        limit: "1",
        offset: "0",
      });
      res = await fetchFn(`${NETEASE_PUBLIC_BASE}/api/cloudsearch/pc`, {
        method: "POST",
        headers: {
          ...NETEASE_DIRECT_HEADERS,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        signal: controller.signal,
        cache: "no-store",
      });
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (!res.ok) {
      return {
        status: "degraded",
        latencyMs,
        mode,
        detail: `HTTP ${res.status}`,
      };
    }

    const data = (await res.json().catch(() => null)) as { code?: number } | null;
    if (data && typeof data.code === "number" && data.code !== 200) {
      return {
        status: "degraded",
        latencyMs,
        mode,
        detail: `Upstream code ${data.code}`,
      };
    }

    return {
      status: "healthy",
      latencyMs,
      mode,
      detail: mode === "custom-api" ? "OK (Custom API)" : "OK (Direct)",
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const isTimeout =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError");
    return {
      status: "offline",
      latencyMs,
      mode,
      detail: isTimeout
        ? `Probe timed out (>${timeoutMs}ms)`
        : "Connection failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
