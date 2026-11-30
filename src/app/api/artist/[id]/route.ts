import { NextRequest } from "next/server";
import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import {
  handleRouteError,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { getArtistById } from "@/lib/tidal-client";

export const runtime = "nodejs";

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
    const { id } = await context.params;
    const artist = await getArtistById(id);
    return jsonResponse(
      { artist },
      { status: 200, cacheControl: "no-store", headers: ADMIN_CORS_HEADERS }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
