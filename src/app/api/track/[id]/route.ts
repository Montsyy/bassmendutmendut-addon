import { NextRequest } from "next/server";
import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import {
  errorResponse,
  handleRouteError,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { getArchiveTrackById } from "@/lib/providers/archive";
import { getNetEaseTrackById } from "@/lib/providers/netease";
import { getTrackById } from "@/lib/tidal-client";

export const runtime = "nodejs";

type TrackSource = "tidal" | "netease" | "archive";

function parseSource(raw: string | null): TrackSource | null {
  const val = (raw ?? "tidal").trim().toLowerCase();
  if (val === "tidal" || val === "netease" || val === "archive") {
    return val;
  }
  return null;
}

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  try {
    const source = parseSource(req.nextUrl.searchParams.get("source"));
    if (!source) {
      return errorResponse(
        400,
        "invalid_source",
        "Query parameter 'source' must be 'tidal', 'netease', or 'archive'",
        ADMIN_CORS_HEADERS
      );
    }

    const { id } = await context.params;
    const track =
      source === "netease"
        ? await getNetEaseTrackById(id)
        : source === "archive"
          ? await getArchiveTrackById(id)
          : await getTrackById(id);

    return jsonResponse(
      { track, source },
      { status: 200, cacheControl: "no-store", headers: ADMIN_CORS_HEADERS }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
