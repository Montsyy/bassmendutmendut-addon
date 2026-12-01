import { NextRequest } from "next/server";
import {
  handleRouteError,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import {
  isValidManifestToken,
  privateAddonForbiddenHeadResponse,
  privateAddonForbiddenResponse,
} from "@/lib/manifest-auth";
import { searchTracks, toBitChordSearchTrack } from "@/lib/tidal-client";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenHeadResponse();
  }

  return headResponse({
    cacheControl: "no-store",
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenResponse();
  }

  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";

    if (!q) {
      return jsonResponse(
        { tracks: [] },
        { status: 200, cacheControl: "no-store" }
      );
    }

    const title = sp.get("title")?.trim() || undefined;
    const artist = sp.get("artist")?.trim() || undefined;
    const durationParam = sp.get("duration");
    const parsedDuration = durationParam
      ? Number.parseFloat(durationParam)
      : NaN;
    const durationSec =
      Number.isFinite(parsedDuration) && parsedDuration > 0
        ? parsedDuration
        : undefined;
    const limitParam = sp.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 25;
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 25;

    const tracks = await searchTracks({
      query: q,
      limit,
      title,
      artist,
      durationSec,
      strictFlacOnly: true,
    });

    return jsonResponse(
      {
        tracks: tracks.map(toBitChordSearchTrack),
      },
      {
        status: 200,
        cacheControl: "no-store",
      }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
