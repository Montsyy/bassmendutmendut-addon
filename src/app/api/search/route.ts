import { NextRequest } from "next/server";
import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import {
  errorResponse,
  handleRouteError,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { searchAlbums, searchTracks } from "@/lib/tidal-client";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function GET(req: NextRequest) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";

    if (!q) {
      return errorResponse(
        400,
        "invalid_query",
        "Query parameter 'q' is required",
        ADMIN_CORS_HEADERS
      );
    }

    const type = (sp.get("type") ?? "tracks").trim().toLowerCase();
    const limitParam = sp.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 20;
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(50, Math.max(1, parsedLimit))
      : 20;

    if (type === "albums") {
      const albums = await searchAlbums({ query: q, limit });
      return jsonResponse(
        { tracks: [], albums },
        { status: 200, cacheControl: "no-store", headers: ADMIN_CORS_HEADERS }
      );
    }

    if (type === "all") {
      const [tracks, albums] = await Promise.all([
        searchTracks({ query: q, limit, strictFlacOnly: false }),
        searchAlbums({ query: q, limit }),
      ]);
      return jsonResponse(
        { tracks, albums },
        { status: 200, cacheControl: "no-store", headers: ADMIN_CORS_HEADERS }
      );
    }

    const tracks = await searchTracks({ query: q, limit, strictFlacOnly: false });
    return jsonResponse(
      { tracks },
      { status: 200, cacheControl: "no-store", headers: ADMIN_CORS_HEADERS }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
