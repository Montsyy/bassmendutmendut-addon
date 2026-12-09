import { NextRequest } from "next/server";
import {
  errorResponse,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import {
  extractPublicErrorStatus,
  sanitizePublicErrorMessage,
  toPublicTrack,
  validatePublicSearchQuery,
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
  if (rawSource !== null && rawSource.trim().toLowerCase() !== "tidal") {
    return errorResponse(
      400,
      "invalid_source",
      "Pencarian web hanya mendukung katalog Tidal."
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
    const rawTracks = await raceWithLatencyBudget(
      searchTracks({ query, limit }),
      PUBLIC_SEARCH_TIMEOUT_MS,
      "Pencarian Tidal melebihi batas waktu upstream."
    );

    const tracks = rawTracks
      .slice(0, limit)
      .map((track) => toPublicTrack(track, "tidal"));

    return jsonResponse(
      { source: "tidal" as const, tracks },
      {
        status: 200,
        cacheControl: PUBLIC_SEARCH_CACHE_CONTROL,
      }
    );
  } catch (err) {
    const { status, code } = extractPublicErrorStatus(err);
    const safeMessage = sanitizePublicErrorMessage(
      err,
      "Pencarian Tidal sedang tidak tersedia. Silakan coba lagi sebentar."
    );
    return errorResponse(status, code, safeMessage);
  }
}
