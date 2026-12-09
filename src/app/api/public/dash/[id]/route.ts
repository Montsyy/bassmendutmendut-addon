import { NextRequest, NextResponse } from "next/server";
import {
  CORS_HEADERS,
  errorResponse,
  headResponse,
  optionsResponse,
} from "@/lib/http";
import {
  extractPublicErrorStatus,
  sanitizePublicErrorMessage,
  validatePublicQuality,
  validatePublicTrackId,
} from "@/lib/public-catalog";
import {
  checkPublicRateLimit,
  extractClientIp,
  rateLimitExceededResponse,
} from "@/lib/public-rate-limit";
import { resolveDashMpdXml } from "@/lib/tidal-client";
import { raceWithLatencyBudget } from "@/lib/unified-bitchord";

export const runtime = "nodejs";

const DASH_CONTENT_TYPE = "application/dash+xml; charset=utf-8";
const PUBLIC_DASH_TIMEOUT_MS = 4_000;

function extractDashTrackId(rawParam: string): string {
  const decoded = decodeURIComponent(rawParam).trim();
  return decoded.toLowerCase().endsWith(".mpd")
    ? decoded.slice(0, -4)
    : decoded;
}

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD() {
  return headResponse({
    contentType: DASH_CONTENT_TYPE,
    cacheControl: "no-store",
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const clientIp = extractClientIp(req);
  const rateLimit = checkPublicRateLimit(clientIp, "public-stream");
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit.retryAfterSeconds);
  }

  const { id: rawId } = await context.params;
  const cleanId = validatePublicTrackId("tidal", extractDashTrackId(rawId));
  if (!cleanId) {
    return errorResponse(400, "invalid_track_id", "ID lagu Tidal tidak valid.");
  }

  const rawQuality = req.nextUrl.searchParams.get("quality");
  const normalizedQuality =
    rawQuality === null ? "max" : validatePublicQuality(rawQuality);
  if (!normalizedQuality) {
    return errorResponse(
      400,
      "invalid_quality",
      "Pilihan kualitas tidak valid. Gunakan HI_RES_LOSSLESS, LOSSLESS, atau HIGH."
    );
  }

  const tidalQuality =
    normalizedQuality === "high"
      ? "HIGH"
      : normalizedQuality === "lossless"
        ? "LOSSLESS"
        : "HI_RES_LOSSLESS";

  try {
    const xml = await raceWithLatencyBudget(
      resolveDashMpdXml({
        id: cleanId,
        quality: tidalQuality,
        atmos: "off",
      }),
      PUBLIC_DASH_TIMEOUT_MS,
      "Resolusi manifest DASH melebihi batas waktu."
    );

    return new NextResponse(xml, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": DASH_CONTENT_TYPE,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const { status, code } = extractPublicErrorStatus(err);
    const safeMessage = sanitizePublicErrorMessage(
      err,
      "Manifest DASH tidak tersedia untuk lagu ini."
    );
    return errorResponse(status, code, safeMessage);
  }
}
