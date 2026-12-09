import type {
  AddonStream,
  CatalogSource,
  NormalizedTrack,
  PublicStreamResponse,
  PublicTrack,
} from "../components/types";

export type PublicQualityOption = "max" | "lossless" | "high";

export interface PublicStreamResolvers {
  tidal?: (params: {
    id: string;
    baseUrl: string;
    quality?: string | null;
    atmos?: string | null;
  }) => Promise<AddonStream>;
  netease?: (params: {
    id: string;
    quality?: string | null;
  }) => Promise<AddonStream>;
  archive?: (params: {
    id: string;
    quality?: string | null;
  }) => Promise<AddonStream>;
}

export class PublicCatalogError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = "public_catalog_error") {
    super(message);
    this.name = "PublicCatalogError";
    this.status = status;
    this.code = code;
  }
}

const DIRECT_ONLY_SENTINEL_BASE_URL = "https://direct-only.invalid";
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const SENSITIVE_ERROR_PATTERNS = [
  /netease_api_url/i,
  /admin_manifest_key/i,
  /admin_password/i,
  /https?:\/\//i,
  /\btoken\b/i,
  /\bsecret\b/i,
  /\bbearer\b/i,
  /\bauthorization\b/i,
  /client_secret/i,
  /refresh_token/i,
  /\/u\/[^/\s]+/i,
  /\/api\/admin/i,
];

export function validatePublicSource(raw: string | null): CatalogSource | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === "tidal" ||
    normalized === "netease" ||
    normalized === "archive"
  ) {
    return normalized;
  }
  return null;
}

export function validatePublicSearchQuery(raw: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 120) return null;
  if (CONTROL_CHAR_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function validatePublicTrackId(
  source: CatalogSource,
  raw: string | null
): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim();
  if (cleaned.length < 1 || cleaned.length > 160) return null;

  const prefix = `${source}:`;
  if (cleaned.toLowerCase().startsWith(prefix)) {
    cleaned = cleaned.slice(prefix.length).trim();
  }

  if (source === "tidal" || source === "netease") {
    return /^\d{1,20}$/.test(cleaned) ? cleaned : null;
  }

  return /^[A-Za-z0-9._-]{1,140}$/.test(cleaned) ? cleaned : null;
}

export function validatePublicQuality(
  raw: string | null
): PublicQualityOption | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === "max" ||
    normalized === "lossless" ||
    normalized === "high"
  ) {
    return normalized;
  }
  return null;
}

export function sanitizeCoverUrl(
  url: string | null | undefined
): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }

    if (
      parsed.protocol === "http:" &&
      /(^|\.)music\.126\.net$/i.test(parsed.hostname)
    ) {
      parsed.protocol = "https:";
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

export function toPublicTrack(
  track: NormalizedTrack,
  source: CatalogSource
): PublicTrack {
  const coverUrl = sanitizeCoverUrl(
    track.coverArt?.md ??
      track.coverArt?.lg ??
      track.artworkURL ??
      track.albumArtworkURL ??
      track.coverArt?.sm ??
      null
  );

  const duration =
    typeof track.duration === "number" && Number.isFinite(track.duration)
      ? track.duration
      : null;

  const qualityLabel =
    track.audioQuality?.label?.trim() ||
    track.audioQuality?.tier?.trim() ||
    "Audio";

  // Return an explicit allowlist so upstream metadata fields never leak.
  return {
    id: String(track.id),
    title: track.title,
    artist: track.artist,
    album: track.album,
    coverUrl,
    duration,
    source,
    qualityLabel,
    ...(track.explicit ? { explicit: true } : {}),
  };
}

export function codecToMimeType(codec: string, container?: string): string {
  const normalizedCodec = codec.trim().toLowerCase();
  const normalizedContainer = (container ?? "").trim().toLowerCase();

  if (normalizedCodec === "flac" || normalizedContainer === "flac") {
    return "audio/flac";
  }
  if (normalizedCodec === "mp3" || normalizedContainer === "mp3") {
    return "audio/mpeg";
  }
  if (
    normalizedCodec === "vorbis" ||
    normalizedCodec === "ogg" ||
    normalizedContainer === "ogg"
  ) {
    return "audio/ogg";
  }
  if (
    normalizedCodec === "aac" ||
    normalizedCodec === "m4a" ||
    normalizedCodec === "mp4a" ||
    normalizedContainer === "m4a" ||
    normalizedContainer === "mp4"
  ) {
    return "audio/mp4";
  }

  return "audio/mpeg";
}

function isUsableDirectStream(
  stream: AddonStream | null | undefined,
  requireHttps: boolean
): stream is AddonStream {
  if (!stream || stream.manifest !== "none") return false;
  const trimmedUrl = typeof stream.url === "string" ? stream.url.trim() : "";
  if (!trimmedUrl) return false;
  if (requireHttps ? !/^https:\/\//i.test(trimmedUrl) : !/^https?:\/\//i.test(trimmedUrl)) {
    return false;
  }
  if (trimmedUrl.includes("direct-only.invalid")) {
    return false;
  }
  if (/\/(?:u\/[^/]+\/)?dash\//i.test(trimmedUrl)) {
    return false;
  }
  return true;
}

export async function resolvePublicDirectStream(options: {
  source: CatalogSource;
  id: string;
  quality?: string | null;
  resolvers?: PublicStreamResolvers;
}): Promise<PublicStreamResponse> {
  const { source, id, resolvers } = options;
  const requestedQuality = (options.quality ?? "max").trim().toLowerCase();

  let stream: AddonStream | null = null;

  if (source === "netease") {
    const neteaseResolver =
      resolvers?.netease ??
      (await import("./providers/netease")).resolveNetEaseStream;
    const neteaseQuality =
      requestedQuality === "high" ? "exhigh" : "lossless";
    stream = await neteaseResolver({ id, quality: neteaseQuality });
  } else if (source === "archive") {
    const archiveResolver =
      resolvers?.archive ??
      (await import("./providers/archive")).resolveArchiveStream;
    stream = await archiveResolver({ id, quality: options.quality ?? null });
  } else {
    const tidalResolver =
      resolvers?.tidal ?? (await import("./tidal-client")).resolveStream;

    if (requestedQuality === "high") {
      stream = await tidalResolver({
        id,
        baseUrl: DIRECT_ONLY_SENTINEL_BASE_URL,
        quality: "HIGH",
        atmos: "off",
      });
    } else {
      // Try direct single-file Hi-Res first, then step down to direct Lossless and High.
      if (requestedQuality === "max" || requestedQuality === "") {
        const hiRes = await tidalResolver({
          id,
          baseUrl: DIRECT_ONLY_SENTINEL_BASE_URL,
          quality: "HI_RES_LOSSLESS",
          atmos: "off",
        });
        if (isUsableDirectStream(hiRes, true)) {
          stream = hiRes;
        }
      }

      if (!stream) {
        const lossless = await tidalResolver({
          id,
          baseUrl: DIRECT_ONLY_SENTINEL_BASE_URL,
          quality: "LOSSLESS",
          atmos: "off",
        });
        if (isUsableDirectStream(lossless, true)) {
          stream = lossless;
        }
      }

      if (!stream) {
        stream = await tidalResolver({
          id,
          baseUrl: DIRECT_ONLY_SENTINEL_BASE_URL,
          quality: "HIGH",
          atmos: "off",
        });
      }
    }
  }

  if (!isUsableDirectStream(stream, false)) {
    throw new PublicCatalogError(
      "Stream langsung tidak tersedia untuk lagu ini.",
      404,
      "direct_stream_unavailable"
    );
  }

  return {
    id,
    source,
    streamUrl: stream.url.trim(),
    qualityLabel: stream.quality,
    codec: stream.codec,
    mimeType: codecToMimeType(stream.codec, stream.container),
    expiresAt: stream.expiresAt,
  };
}

export function sanitizePublicErrorMessage(
  err: unknown,
  fallback: string
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 220) {
    return fallback;
  }

  for (const pattern of SENSITIVE_ERROR_PATTERNS) {
    if (pattern.test(trimmed)) {
      return fallback;
    }
  }

  return trimmed;
}

export function extractPublicErrorStatus(err: unknown): {
  status: number;
  code: string;
} {
  if (err instanceof Error) {
    const record = err as unknown as Record<string, unknown>;
    const status = record.status;
    const code = record.code;
    if (
      typeof status === "number" &&
      Number.isInteger(status) &&
      status >= 400 &&
      status < 600
    ) {
      return {
        status,
        code: typeof code === "string" && code.trim() ? code : "public_error",
      };
    }
  }

  return {
    status: 502,
    code: "upstream_error",
  };
}
