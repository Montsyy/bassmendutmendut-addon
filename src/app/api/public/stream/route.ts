import { NextRequest } from "next/server";
import {
  errorResponse,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { getBaseUrl } from "@/lib/origin";
import {
  extractPublicErrorStatus,
  resolvePublicDirectStream,
  sanitizePublicErrorMessage,
  validatePublicQuality,
  validatePublicSource,
  validatePublicTrackId,
} from "@/lib/public-catalog";
import {
  checkPublicRateLimit,
  extractClientIp,
  rateLimitExceededResponse,
} from "@/lib/public-rate-limit";
import { raceWithLatencyBudget } from "@/lib/unified-bitchord";

export const runtime = "nodejs";

const PUBLIC_STREAM_TIMEOUT_MS = 4_000;

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD() {
  return headResponse({
    cacheControl: "no-store",
  });
}

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rateLimit = checkPublicRateLimit(clientIp, "public-stream");
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit.retryAfterSeconds);
  }

  const sp = req.nextUrl.searchParams;
  const source = validatePublicSource(sp.get("source"));
  if (!source) {
    return errorResponse(
      400,
      "invalid_source",
      "Sumber katalog tidak valid. Gunakan tidal, netease, atau archive."
    );
  }

  const id = validatePublicTrackId(source, sp.get("id"));
  if (!id) {
    return errorResponse(
      400,
      "invalid_track_id",
      "ID lagu tidak valid untuk sumber katalog yang dipilih."
    );
  }

  const rawQuality = sp.get("quality");
  const quality = rawQuality === null ? null : validatePublicQuality(rawQuality);
  if (rawQuality !== null && !quality) {
    return errorResponse(
      400,
      "invalid_quality",
      "Pilihan kualitas tidak valid. Gunakan max, lossless, atau high."
    );
  }

  try {
    const baseUrl = getBaseUrl(req);
    const payload = await raceWithLatencyBudget(
      resolvePublicDirectStream({
        source,
        id,
        quality,
        baseUrl,
      }),
      PUBLIC_STREAM_TIMEOUT_MS,
      "Resolusi stream melebihi batas waktu."
    );

    return jsonResponse(payload, {
      status: 200,
      cacheControl: "no-store",
    });
  } catch (err) {
    const { status, code } = extractPublicErrorStatus(err);
    const safeMessage = sanitizePublicErrorMessage(
      err,
      "Stream tidak tersedia saat ini. Silakan coba lagi sebentar."
    );
    return errorResponse(status, code, safeMessage);
  }
}
