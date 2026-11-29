import { NextRequest, NextResponse } from "next/server";
import {
  CACHE_CONTROL,
  CORS_HEADERS,
  errorResponse,
  handleRouteError,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { getBaseUrl } from "@/lib/origin";
import {
  buildSafeFilename,
  getTrackById,
  resolveStream,
} from "@/lib/tidal-client";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const id = sp.get("id")?.trim() ?? "";
    if (!id) {
      return errorResponse(
        400,
        "invalid_request",
        "Query parameter 'id' is required"
      );
    }

    const quality = sp.get("quality")?.trim() || "LOSSLESS";
    const mode = (sp.get("mode")?.trim() || "json").toLowerCase();
    if (mode !== "json" && mode !== "redirect") {
      return errorResponse(
        400,
        "invalid_request",
        "Query parameter 'mode' must be 'json' or 'redirect'"
      );
    }

    const baseUrl = getBaseUrl(req);
    const [track, stream] = await Promise.all([
      getTrackById(id),
      resolveStream({
        id,
        baseUrl,
        quality,
        atmos: "off",
      }),
    ]);

    const filename = buildSafeFilename(track, stream.container);

    if (mode === "redirect") {
      if (stream.manifest === "none") {
        return NextResponse.redirect(stream.url, {
          status: 302,
          headers: {
            ...CORS_HEADERS,
            "Cache-Control": CACHE_CONTROL.stream,
          },
        });
      }

      // If HI_RES_LOSSLESS returned segmented DASH, try LOSSLESS BTS for single-file redirect.
      const fallback = await resolveStream({
        id,
        baseUrl,
        quality: "LOSSLESS",
        atmos: "off",
      }).catch(() => null);

      if (fallback && fallback.manifest === "none") {
        return NextResponse.redirect(fallback.url, {
          status: 302,
          headers: {
            ...CORS_HEADERS,
            "Cache-Control": CACHE_CONTROL.stream,
          },
        });
      }

      return jsonResponse(
        {
          error: "dash_manifest_only",
          code: "dash_manifest_only",
          message:
            "Track is only available as a segmented MPEG-DASH stream; single-file redirect is unavailable.",
          mpdUrl: stream.url,
          filename,
        },
        { status: 422, cacheControl: CACHE_CONTROL.stream }
      );
    }

    return jsonResponse(
      {
        track,
        stream,
        filename,
        directUrl: stream.url,
        isDash: stream.manifest === "dash",
      },
      { status: 200, cacheControl: CACHE_CONTROL.stream }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
