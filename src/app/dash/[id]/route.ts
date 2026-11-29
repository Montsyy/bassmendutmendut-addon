import { NextRequest, NextResponse } from "next/server";
import {
  CACHE_CONTROL,
  CORS_HEADERS,
  handleRouteError,
  headResponse,
  optionsResponse,
} from "@/lib/http";
import { resolveDashMpdXml } from "@/lib/tidal-client";

export const runtime = "nodejs";

const DASH_CONTENT_TYPE = "application/dash+xml; charset=utf-8";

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
    cacheControl: CACHE_CONTROL.stream,
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const trackId = extractDashTrackId(id);
    const sp = req.nextUrl.searchParams;
    const quality = sp.get("quality");
    const atmos = sp.get("atmos");

    const xml = await resolveDashMpdXml({
      id: trackId,
      quality,
      atmos,
    });

    return new NextResponse(xml, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": DASH_CONTENT_TYPE,
        "Cache-Control": CACHE_CONTROL.stream,
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
