import { NextRequest } from "next/server";
import {
  errorResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { importPublicPlaylist } from "@/lib/playlist-importer";
import {
  extractPublicErrorStatus,
  sanitizePublicErrorMessage,
} from "@/lib/public-catalog";
import {
  checkPublicRateLimit,
  extractClientIp,
  rateLimitExceededResponse,
} from "@/lib/public-rate-limit";
import { raceWithLatencyBudget } from "@/lib/unified-bitchord";

export const runtime = "nodejs";

const PLAYLIST_IMPORT_TIMEOUT_MS = 18_000;

export async function OPTIONS() {
  return optionsResponse();
}

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rateLimit = checkPublicRateLimit(clientIp, "public-search");
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit.retryAfterSeconds);
  }

  let body: { url?: unknown };
  try {
    body = (await req.json()) as { url?: unknown };
  } catch {
    return errorResponse(
      400,
      "invalid_body",
      "Permintaan harus berupa JSON dengan field url."
    );
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl) {
    return errorResponse(
      400,
      "missing_url",
      "Tautan playlist atau album wajib diisi."
    );
  }

  try {
    const result = await raceWithLatencyBudget(
      importPublicPlaylist(rawUrl),
      PLAYLIST_IMPORT_TIMEOUT_MS,
      "Impor playlist melebihi batas waktu."
    );

    return jsonResponse(result, {
      status: 200,
      cacheControl: "no-store",
    });
  } catch (err) {
    const { status, code } = extractPublicErrorStatus(err);
    const safeMessage = sanitizePublicErrorMessage(
      err,
      "Gagal mengimpor playlist. Pastikan tautan valid dan bersifat publik."
    );
    return errorResponse(status, code, safeMessage);
  }
}
