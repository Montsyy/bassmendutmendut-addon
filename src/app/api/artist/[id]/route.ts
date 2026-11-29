import { NextRequest } from "next/server";
import {
  CACHE_CONTROL,
  handleRouteError,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { getArtistById } from "@/lib/tidal-client";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const artist = await getArtistById(id);
    return jsonResponse(
      { artist },
      { status: 200, cacheControl: CACHE_CONTROL.catalog }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
