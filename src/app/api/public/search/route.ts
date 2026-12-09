import { NextRequest } from "next/server";
import {
  errorResponse,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { searchArchiveTracks } from "@/lib/providers/archive";
import { searchNetEaseTracks } from "@/lib/providers/netease";
import {
  extractPublicErrorStatus,
  sanitizePublicErrorMessage,
  toPublicTrack,
  validatePublicSearchQuery,
  validatePublicSource,
} from "@/lib/public-catalog";
import {
  checkPublicRateLimit,
  extractClientIp,
  rateLimitExceededResponse,
} from "@/lib/public-rate-limit";
import { searchTracks } from "@/lib/tidal-client";
import { raceWithLatencyBudget } from "@/lib/unified-bitchord";

export const runtime = "nodejs";

const PUBLIC_SEARCH_CACHE_CONTROL =
  "public, s-maxage=30, stale-while-revalidate=60";
const PUBLIC_SEARCH_TIMEOUT_MS = 3_500;

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD() {
  return headResponse({
    cacheControl: PUBLIC_SEARCH_CACHE_CONTROL,
  });
}

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rateLimit = checkPublicRateLimit(clientIp, "public-search");
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit.retryAfterSeconds);
  }

  const sp = req.nextUrl.searchParams;
  const rawSource = sp.get("source");
  const source =
    rawSource === null ? "tidal" : validatePublicSource(rawSource);
  if (!source) {
    return errorResponse(
      400,
      "invalid_source",
      "Sumber katalog tidak valid. Gunakan tidal, netease, atau archive."
    );
  }

  const query = validatePublicSearchQuery(sp.get("q"));
  if (!query) {
    return errorResponse(
      400,
      "invalid_query",
      "Kata kunci pencarian wajib diisi (1 sampai 120 karakter)."
    );
  }

  const limitParam = sp.get("limit");
  const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 16;
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(20, Math.max(1, parsedLimit))
    : 16;

  try {
    const providerPromise =
      source === "netease"
        ? searchNetEaseTracks({ query, limit })
        : source === "archive"
          ? searchArchiveTracks({ query, limit })
          : searchTracks({ query, limit });

    const rawTracks = await raceWithLatencyBudget(
      providerPromise,
      PUBLIC_SEARCH_TIMEOUT_MS,
      "Pencarian melebihi batas waktu upstream."
    );

    const tracks = rawTracks
      .slice(0, limit)
      .map((track) => toPublicTrack(track, source));

    return jsonResponse(
      { source, tracks },
      {
        status: 200,
        cacheControl: PUBLIC_SEARCH_CACHE_CONTROL,
      }
    );
  } catch (err) {
    const { status, code } = extractPublicErrorStatus(err);
    const safeMessage = sanitizePublicErrorMessage(
      err,
      "Pencarian sedang tidak tersedia. Silakan coba lagi sebentar."
    );
    return errorResponse(status, code, safeMessage);
  }
}
