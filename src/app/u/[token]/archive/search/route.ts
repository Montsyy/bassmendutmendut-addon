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
import { searchArchiveBitChordTracks } from "@/lib/providers/archive";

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

    const limitParam = sp.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 20;
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 20;

    const tracks = await searchArchiveBitChordTracks({
      query: q,
      limit,
    });

    return jsonResponse(
      { tracks },
      {
        status: 200,
        cacheControl: "no-store",
      }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
