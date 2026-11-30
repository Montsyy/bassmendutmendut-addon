import { NextRequest } from "next/server";
import {
  CACHE_CONTROL,
  handleRouteError,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { searchTracks, toBitChordSearchTrack } from "@/lib/tidal-client";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD() {
  return headResponse({
    cacheControl: CACHE_CONTROL.catalog,
  });
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";

    if (!q) {
      return jsonResponse(
        { tracks: [] },
        { status: 200, cacheControl: CACHE_CONTROL.catalog }
      );
    }

    const title = sp.get("title")?.trim() || undefined;
    const artist = sp.get("artist")?.trim() || undefined;
    const limitParam = sp.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 25;
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 25;

    const tracks = await searchTracks({
      query: q,
      limit,
      title,
      artist,
    });

    return jsonResponse(
      {
        tracks: tracks.map(toBitChordSearchTrack),
      },
      {
        status: 200,
        cacheControl: CACHE_CONTROL.catalog,
      }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
