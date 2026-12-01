const ARCHIVE_BASE = "https://archive.org";
const ARCHIVE_TIMEOUT_MS = 4_000;
const ARCHIVE_HEALTH_TIMEOUT_MS = 3_000;
const ARCHIVE_USER_AGENT =
  "bassnyamendutmendut/5.5.0 (Zero-Proxy BitChord Audio Addon; https://archive.org)";

export const ARCHIVE_FORMAT_PRIORITY = [
  "24bit Flac",
  "Flac",
  "VBR MP3",
  "MP3",
  "Ogg Vorbis",
] as const;

export type ArchiveSupportedFormat = (typeof ARCHIVE_FORMAT_PRIORITY)[number];

const IGNORED_FILE_SUFFIXES = [
  "_spectrogram.png",
  ".xml",
  ".sqlite",
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".svg",
  ".txt",
  ".torrent",
  ".json",
  ".pdf",
  ".m3u",
  ".m3u8",
  ".cue",
  ".log",
  ".md5",
  ".sha1",
  ".sha256",
  ".afpk",
  ".zip",
  ".rar",
  ".html",
  ".htm",
  ".nfo",
  ".sfv",
];

export type ArchiveHealthStatus = "healthy" | "degraded" | "offline";

export interface ArchiveHealthProbe {
  status: ArchiveHealthStatus;
  latencyMs: number;
  detail: string;
}

export interface ArchiveCoverArt {
  sm: string;
  md: string;
  lg: string;
}

export interface ArchiveNormalizedTrack {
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
  coverArt: ArchiveCoverArt | null;
  artworkURL: string | null;
  albumArtworkURL: string | null;
  format: string;
}

export interface ArchiveBitChordSearchTrack {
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

export interface ArchiveAddonStream {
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

export interface ArchiveSearchDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  downloads?: number;
}

export interface ArchiveMetadataFile {
  name?: string;
  source?: string;
  format?: string;
  size?: string | number;
  length?: string | number;
  bitrate?: string | number;
  sample_rate?: string | number;
  track?: string | number;
  title?: string;
}

export interface ArchiveMetadataResponse {
  is_dark?: boolean;
  metadata?: {
    identifier?: string;
    title?: string | string[];
    creator?: string | string[];
    date?: string;
    year?: string | number;
  };
  files?: ArchiveMetadataFile[];
}

export class ArchiveProviderError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = "archive_unavailable") {
    super(message);
    this.name = "ArchiveProviderError";
    this.status = status;
    this.code = code;
  }
}

export interface ArchiveClientOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function coerceStringValue(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value.trim() || fallback;
  }
  if (Array.isArray(value)) {
    const joined = value
      .filter((v): v is string => typeof v === "string")
      .map((v) => v.trim())
      .filter(Boolean)
      .join(", ");
    return joined || fallback;
  }
  return fallback;
}

function sanitizeLuceneTerm(raw: string): string {
  return raw
    .replace(/[()[\]{}"^~*?:\\/+\-&|!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripArchivePrefix(rawId: string): string {
  const decoded = decodeURIComponent(rawId).trim();
  if (decoded.toLowerCase().startsWith("archive:")) {
    return decoded.slice(8).trim();
  }
  return decoded;
}

export function assertArchiveIdentifier(rawId: string): string {
  const cleanId = stripArchivePrefix(rawId);
  if (!cleanId || !/^[A-Za-z0-9._-]+$/.test(cleanId)) {
    throw new ArchiveProviderError(
      "Invalid Internet Archive identifier",
      404,
      "not_found"
    );
  }
  return cleanId;
}

export function buildArchiveCoverArt(identifier: string): ArchiveCoverArt {
  const imgUrl = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(identifier)}`;
  return {
    sm: imgUrl,
    md: imgUrl,
    lg: imgUrl,
  };
}

export function buildArchiveSearchUrl(query: string, rows = 20): string {
  const sanitized = sanitizeLuceneTerm(query);
  const encodedTerm = encodeURIComponent(sanitized);
  const clampedRows = Math.min(50, Math.max(1, rows));
  return `${ARCHIVE_BASE}/advancedsearch.php?q=(title:(${encodedTerm})+OR+creator:(${encodedTerm}))+AND+mediatype:audio&fl[]=identifier,title,creator,downloads&rows=${clampedRows}&output=json`;
}

export function buildArchiveDownloadUrl(
  identifier: string,
  fileName: string
): string {
  const cleanName = fileName.replace(/^\/+/, "");
  const encodedPath = cleanName.includes("/")
    ? cleanName
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/")
    : encodeURIComponent(cleanName);
  return `${ARCHIVE_BASE}/download/${encodeURIComponent(identifier)}/${encodedPath}`;
}

export function isIgnoredArchiveFile(file: ArchiveMetadataFile): boolean {
  const name = file.name?.trim();
  if (!name) return true;
  if (file.source?.toLowerCase() === "metadata") return true;

  const lowerName = name.toLowerCase();
  return IGNORED_FILE_SUFFIXES.some((suffix) => lowerName.endsWith(suffix));
}

function normalizeArchiveFormat(
  rawFormat?: string,
  fileName?: string
): ArchiveSupportedFormat | null {
  const fmt = (rawFormat ?? "").trim().toLowerCase();
  if (fmt === "24bit flac" || fmt === "24-bit flac") {
    return "24bit Flac";
  }
  if (fmt === "flac") {
    return "Flac";
  }
  if (fmt === "vbr mp3") {
    return "VBR MP3";
  }
  if (fmt === "mp3" || fmt === "64kbps mp3" || fmt === "128kbps mp3") {
    return "MP3";
  }
  if (fmt === "ogg vorbis") {
    return "Ogg Vorbis";
  }

  // Fallback by audio file extension only when format was omitted
  if (!fmt && fileName) {
    const lower = fileName.toLowerCase();
    if (lower.endsWith(".flac")) return "Flac";
    if (lower.endsWith(".mp3")) return "MP3";
    if (lower.endsWith(".ogg")) return "Ogg Vorbis";
  }

  return null;
}

function parseTrackSortOrder(trackVal?: string | number): number {
  if (typeof trackVal === "number" && Number.isFinite(trackVal)) {
    return trackVal;
  }
  if (typeof trackVal === "string") {
    const num = Number.parseInt(trackVal.split("/")[0] ?? "", 10);
    if (Number.isFinite(num)) return num;
  }
  return Number.MAX_SAFE_INTEGER;
}

export function selectBestArchiveAudioFile(
  files: ArchiveMetadataFile[],
  preferredQuality?: string | null
): { file: ArchiveMetadataFile & { name: string }; format: ArchiveSupportedFormat } | null {
  const candidates: Array<{
    file: ArchiveMetadataFile & { name: string };
    format: ArchiveSupportedFormat;
    priorityIndex: number;
  }> = [];

  for (const file of files) {
    if (isIgnoredArchiveFile(file)) continue;
    const name = file.name?.trim();
    if (!name) continue;
    const normalizedFormat = normalizeArchiveFormat(file.format, name);
    if (!normalizedFormat) continue;
    const priorityIndex = ARCHIVE_FORMAT_PRIORITY.indexOf(normalizedFormat);
    if (priorityIndex === -1) continue;

    candidates.push({
      file: { ...file, name },
      format: normalizedFormat,
      priorityIndex,
    });
  }

  if (candidates.length === 0) return null;

  const pref = (preferredQuality ?? "").trim().toLowerCase();
  const effectivePriority = (format: ArchiveSupportedFormat): number => {
    if (pref === "mp3" || pref === "high" || pref === "low") {
      const mp3Order: ArchiveSupportedFormat[] = [
        "VBR MP3",
        "MP3",
        "Ogg Vorbis",
        "Flac",
        "24bit Flac",
      ];
      return mp3Order.indexOf(format);
    }
    return ARCHIVE_FORMAT_PRIORITY.indexOf(format);
  };

  candidates.sort((a, b) => {
    const priDiff = effectivePriority(a.format) - effectivePriority(b.format);
    if (priDiff !== 0) return priDiff;
    const trackDiff =
      parseTrackSortOrder(a.file.track) - parseTrackSortOrder(b.file.track);
    if (trackDiff !== 0) return trackDiff;
    return a.file.name.localeCompare(b.file.name);
  });

  const winner = candidates[0];
  return { file: winner.file, format: winner.format };
}

function parseArchiveLengthSeconds(lengthVal?: string | number): number | null {
  if (typeof lengthVal === "number" && Number.isFinite(lengthVal)) {
    return Math.round(lengthVal);
  }
  if (typeof lengthVal === "string") {
    const trimmed = lengthVal.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return Math.round(Number.parseFloat(trimmed));
    }
    const parts = trimmed.split(":").map((p) => Number.parseFloat(p));
    if (parts.every((n) => Number.isFinite(n))) {
      if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
      if (parts.length === 3) {
        return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
      }
    }
  }
  return null;
}

function formatArchiveStreamLabel(format: ArchiveSupportedFormat): {
  qualityLabel: string;
  codec: string;
  container: string;
  bitDepth: number | null;
} {
  switch (format) {
    case "24bit Flac":
      return {
        qualityLabel: "Internet Archive | 24-bit FLAC",
        codec: "flac",
        container: "flac",
        bitDepth: 24,
      };
    case "Flac":
      return {
        qualityLabel: "Internet Archive | FLAC",
        codec: "flac",
        container: "flac",
        bitDepth: 16,
      };
    case "VBR MP3":
      return {
        qualityLabel: "Internet Archive | VBR MP3",
        codec: "mp3",
        container: "mp3",
        bitDepth: null,
      };
    case "MP3":
      return {
        qualityLabel: "Internet Archive | MP3",
        codec: "mp3",
        container: "mp3",
        bitDepth: null,
      };
    case "Ogg Vorbis":
      return {
        qualityLabel: "Internet Archive | Ogg Vorbis",
        codec: "vorbis",
        container: "ogg",
        bitDepth: null,
      };
  }
}

async function fetchArchiveJson<T>(
  url: string,
  options?: ArchiveClientOptions
): Promise<T> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? ARCHIVE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(url, {
      method: "GET",
      headers: {
        "User-Agent": ARCHIVE_USER_AGENT,
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      throw new ArchiveProviderError(
        `Internet Archive returned HTTP ${res.status}`,
        res.status >= 500 ? 502 : res.status,
        "archive_http_error"
      );
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ArchiveProviderError) {
      throw err;
    }
    if (
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError")
    ) {
      throw new ArchiveProviderError(
        `Internet Archive request timed out after ${timeoutMs}ms`,
        504,
        "upstream_timeout"
      );
    }
    throw new ArchiveProviderError(
      err instanceof Error
        ? err.message
        : "Failed to reach Internet Archive upstream",
      502,
      "archive_unavailable"
    );
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeArchiveSearchDoc(
  doc: ArchiveSearchDoc
): ArchiveNormalizedTrack | null {
  const identifier = doc.identifier?.trim();
  if (!identifier) return null;

  const title = coerceStringValue(doc.title, identifier);
  const artist = coerceStringValue(doc.creator, "Internet Archive");
  const artists = artist
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  const coverArt = buildArchiveCoverArt(identifier);

  return {
    id: identifier,
    title,
    artist,
    artists: artists.length > 0 ? artists : [artist],
    album: "Internet Archive",
    albumId: identifier,
    albumArtist: artists[0] || artist,
    trackNumber: null,
    discNumber: null,
    releaseDate: null,
    year: null,
    duration: null,
    isrc: null,
    explicit: false,
    audioQuality: {
      tier: "LOSSLESS",
      bitDepth: null,
      sampleRate: null,
      codec: "flac",
      label: "Internet Archive | Audio",
    },
    audioModes: ["STEREO"],
    coverArt,
    artworkURL: coverArt.md,
    albumArtworkURL: coverArt.lg,
    format: "flac",
  };
}

export function toArchiveBitChordSearchTrack(
  track: ArchiveNormalizedTrack
): ArchiveBitChordSearchTrack {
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

export async function searchArchiveTracks(
  params: {
    query: string;
    limit?: number;
  },
  options?: ArchiveClientOptions
): Promise<ArchiveNormalizedTrack[]> {
  const sanitized = sanitizeLuceneTerm(params.query);
  if (!sanitized) return [];

  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const url = buildArchiveSearchUrl(sanitized, limit);

  interface SearchResponsePayload {
    response?: {
      docs?: ArchiveSearchDoc[];
    };
  }

  const data = await fetchArchiveJson<SearchResponsePayload>(url, options);
  const docs = Array.isArray(data.response?.docs) ? data.response.docs : [];

  return docs
    .map(normalizeArchiveSearchDoc)
    .filter((t): t is ArchiveNormalizedTrack => t !== null);
}

export async function searchArchiveBitChordTracks(
  params: {
    query: string;
    limit?: number;
  },
  options?: ArchiveClientOptions
): Promise<ArchiveBitChordSearchTrack[]> {
  const tracks = await searchArchiveTracks(params, options);
  return tracks.map(toArchiveBitChordSearchTrack);
}

async function fetchArchiveItemMetadata(
  identifier: string,
  options?: ArchiveClientOptions
): Promise<ArchiveMetadataResponse> {
  const url = `${ARCHIVE_BASE}/metadata/${encodeURIComponent(identifier)}`;
  const data = await fetchArchiveJson<ArchiveMetadataResponse>(url, options);

  if (data.is_dark || !data.metadata) {
    throw new ArchiveProviderError(
      "Internet Archive item not found or unavailable",
      404,
      "not_found"
    );
  }

  return data;
}

export async function getArchiveTrackById(
  rawId: string,
  options?: ArchiveClientOptions
): Promise<ArchiveNormalizedTrack> {
  const identifier = assertArchiveIdentifier(rawId);
  const meta = await fetchArchiveItemMetadata(identifier, options);
  const files = Array.isArray(meta.files) ? meta.files : [];
  const selected = selectBestArchiveAudioFile(files);

  const title = coerceStringValue(meta.metadata?.title, identifier);
  const artist = coerceStringValue(meta.metadata?.creator, "Internet Archive");
  const artists = artist
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  const coverArt = buildArchiveCoverArt(identifier);

  const descriptor = selected
    ? formatArchiveStreamLabel(selected.format)
    : {
        qualityLabel: "Internet Archive | Audio",
        codec: "flac",
        container: "flac",
        bitDepth: null,
      };
  const duration = selected
    ? parseArchiveLengthSeconds(selected.file.length)
    : null;
  const yearNum =
    typeof meta.metadata?.year === "number"
      ? meta.metadata.year
      : typeof meta.metadata?.year === "string" &&
          /^\d{4}$/.test(meta.metadata.year)
        ? Number.parseInt(meta.metadata.year, 10)
        : null;

  return {
    id: identifier,
    title,
    artist,
    artists: artists.length > 0 ? artists : [artist],
    album: title,
    albumId: identifier,
    albumArtist: artists[0] || artist,
    trackNumber: null,
    discNumber: null,
    releaseDate: meta.metadata?.date?.trim() || null,
    year: yearNum,
    duration,
    isrc: null,
    explicit: false,
    audioQuality: {
      tier:
        descriptor.bitDepth === 24
          ? "HI_RES_LOSSLESS"
          : descriptor.codec === "flac"
            ? "LOSSLESS"
            : "HIGH",
      bitDepth: descriptor.bitDepth,
      sampleRate: selected?.file.sample_rate
        ? Number.parseInt(String(selected.file.sample_rate), 10) || null
        : null,
      codec: descriptor.codec,
      label: descriptor.qualityLabel,
    },
    audioModes: ["STEREO"],
    coverArt,
    artworkURL: coverArt.md,
    albumArtworkURL: coverArt.lg,
    format: descriptor.container,
  };
}

/**
 * Resolves a zero-proxy direct archive.org/download/... audio URL.
 */
export async function resolveArchiveStream(
  params: {
    id: string;
    quality?: string | null;
  },
  options?: ArchiveClientOptions
): Promise<ArchiveAddonStream> {
  const identifier = assertArchiveIdentifier(params.id);
  const meta = await fetchArchiveItemMetadata(identifier, options);
  const files = Array.isArray(meta.files) ? meta.files : [];
  const selected = selectBestArchiveAudioFile(files, params.quality);

  if (!selected) {
    throw new ArchiveProviderError(
      "No supported audio stream found in this Internet Archive item",
      404,
      "not_found"
    );
  }

  const descriptor = formatArchiveStreamLabel(selected.format);
  const parsedSampleRate = selected.file.sample_rate
    ? Number.parseInt(String(selected.file.sample_rate), 10)
    : Number.NaN;
  const parsedBitrateKbps = selected.file.bitrate
    ? Number.parseFloat(String(selected.file.bitrate))
    : Number.NaN;

  return {
    url: buildArchiveDownloadUrl(identifier, selected.file.name),
    format: descriptor.container,
    quality: descriptor.qualityLabel,
    codec: descriptor.codec,
    container: descriptor.container,
    manifest: "none",
    encrypted: false,
    sampleRate: Number.isFinite(parsedSampleRate) ? parsedSampleRate : null,
    bitDepth: descriptor.bitDepth,
    bitrate:
      descriptor.codec === "flac"
        ? null
        : Number.isFinite(parsedBitrateKbps)
          ? Math.round(parsedBitrateKbps * 1000)
          : null,
    isAtmos: false,
    audioMode: "STEREO",
    expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
  };
}

/**
 * Lightweight 3-second health probe for Internet Archive lane.
 */
export async function probeArchiveHealth(
  options?: ArchiveClientOptions
): Promise<ArchiveHealthProbe> {
  const startedAt = Date.now();
  const timeoutMs = options?.timeoutMs ?? ARCHIVE_HEALTH_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${ARCHIVE_BASE}/advancedsearch.php?q=mediatype:audio&fl[]=identifier&rows=1&output=json`;
    const res = await fetchFn(url, {
      method: "GET",
      headers: {
        "User-Agent": ARCHIVE_USER_AGENT,
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (!res.ok) {
      return {
        status: "degraded",
        latencyMs,
        detail: `HTTP ${res.status}`,
      };
    }

    const data = (await res.json().catch(() => null)) as {
      response?: { docs?: unknown[] };
    } | null;

    if (!data?.response) {
      return {
        status: "degraded",
        latencyMs,
        detail: "Unexpected Archive metadata response",
      };
    }

    return {
      status: "healthy",
      latencyMs,
      detail: "OK (Archive.org)",
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const isTimeout =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError");
    return {
      status: "offline",
      latencyMs,
      detail: isTimeout
        ? `Probe timed out (>${timeoutMs}ms)`
        : "Connection failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
