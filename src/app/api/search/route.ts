import { NextRequest } from "next/server";
import {
  CACHE_CONTROL,
  errorResponse,
  handleRouteError,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { searchAlbums, searchTracks } from "@/lib/tidal-client";

export const runtime = "nodejs";

const CJK_REGEX = /[\u3040-\u30FF\u4E00-\u9FFF]/;

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(req: NextRequest) {
  try {
    const startMs = Date.now();
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";

    if (!q) {
      return errorResponse(
        400,
        "invalid_query",
        "Query parameter 'q' is required"
      );
    }

    const type = (sp.get("type") ?? "tracks").trim().toLowerCase();
    const limitParam = sp.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 20;
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(50, Math.max(1, parsedLimit))
      : 20;
    const preferCountry = CJK_REGEX.test(q) ? "JP" : undefined;

    if (type === "albums") {
      const albums = await searchAlbums({ query: q, limit, preferCountry });
      console.info(
        JSON.stringify({
          event: "web_search",
          type,
          preferCountry: preferCountry ?? null,
          latencyMs: Date.now() - startMs,
          albumCount: albums.length,
        })
      );
      return jsonResponse(
        { tracks: [], albums },
        { status: 200, cacheControl: CACHE_CONTROL.catalog }
      );
    }

    if (type === "all") {
      const [tracks, albums] = await Promise.all([
        searchTracks({ query: q, limit, preferCountry }),
        searchAlbums({ query: q, limit, preferCountry }),
      ]);
      console.info(
        JSON.stringify({
          event: "web_search",
          type,
          preferCountry: preferCountry ?? null,
          latencyMs: Date.now() - startMs,
          trackCount: tracks.length,
          albumCount: albums.length,
        })
      );
      return jsonResponse(
        { tracks, albums },
        { status: 200, cacheControl: CACHE_CONTROL.catalog }
      );
    }

    const tracks = await searchTracks({ query: q, limit, preferCountry });
    console.info(
      JSON.stringify({
        event: "web_search",
        type,
        preferCountry: preferCountry ?? null,
        latencyMs: Date.now() - startMs,
        trackCount: tracks.length,
      })
    );
    return jsonResponse(
      { tracks },
      { status: 200, cacheControl: CACHE_CONTROL.catalog }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
