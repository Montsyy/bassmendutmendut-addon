import { NextRequest } from "next/server";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import {
  fetchSingableLyrics,
  type LyricsProviderOption,
} from "@/lib/lyrics";
import {
  checkPublicRateLimit,
  extractClientIp,
  rateLimitExceededResponse,
} from "@/lib/public-rate-limit";

export const runtime = "nodejs";

const LYRICS_CACHE_CONTROL =
  "public, s-maxage=3600, stale-while-revalidate=86400";

function parseProvider(raw: string | null): LyricsProviderOption {
  const val = (raw ?? "auto").trim().toLowerCase();
  if (val === "lrclib" || val === "unison" || val === "lrcred") {
    return val;
  }
  return "auto";
}

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rateLimit = checkPublicRateLimit(clientIp, "public-search");
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit.retryAfterSeconds);
  }

  const sp = req.nextUrl.searchParams;
  const title = sp.get("title")?.trim() ?? "";
  const artist = sp.get("artist")?.trim() ?? "";
  const album = sp.get("album")?.trim() || undefined;
  const durationRaw = sp.get("duration");
  const duration = durationRaw ? Number.parseFloat(durationRaw) : null;
  const provider = parseProvider(sp.get("provider"));

  if (!title) {
    return errorResponse(400, "missing_title", "Parameter title wajib diisi.");
  }

  const result = await fetchSingableLyrics({
    title,
    artist,
    album,
    duration: Number.isFinite(duration) ? duration : null,
    provider,
  });

  if (!result) {
    return errorResponse(
      404,
      "lyrics_not_found",
      "Lirik tidak ditemukan pada penyedia yang dipilih."
    );
  }

  return jsonResponse(result, {
    status: 200,
    cacheControl: LYRICS_CACHE_CONTROL,
  });
}
