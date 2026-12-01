import { NextRequest } from "next/server";
import {
  CACHE_CONTROL,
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
import { getBaseUrl } from "@/lib/origin";
import {
  formatStreamDescription,
  normalizeQualityTier,
  resolveStream,
} from "@/lib/tidal-client";
import {
  resolveFromUpstreams,
  type UpstreamResolutionResult,
} from "@/lib/upstream-manager";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD(
  _req: NextRequest,
  context: { params: Promise<{ token: string; id: string }> }
) {
  const { token } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenHeadResponse();
  }

  return headResponse({
    cacheControl: CACHE_CONTROL.stream,
  });
}

function buildUpstreamStreamRoutePath(
  id: string,
  quality: string | null,
  atmos: string | null
): string {
  const fallbackParams = new URLSearchParams();
  if (quality) fallbackParams.set("quality", quality);
  if (atmos) fallbackParams.set("atmos", atmos);
  const qs = fallbackParams.toString();
  return qs
    ? `/stream/${encodeURIComponent(id)}?${qs}`
    : `/stream/${encodeURIComponent(id)}`;
}

function enrichFallbackPayload(
  fallback: UpstreamResolutionResult<Record<string, unknown>>
): Record<string, unknown> {
  const payload = { ...fallback.data };
  if (typeof payload.description !== "string" || !payload.description.trim()) {
    const codec =
      typeof payload.codec === "string"
        ? payload.codec
        : typeof payload.format === "string"
          ? payload.format
          : "AUDIO";
    payload.description = formatStreamDescription({
      source: "failover",
      upstreamLabel: fallback.upstreamLabel,
      codec,
      bitDepth: typeof payload.bitDepth === "number" ? payload.bitDepth : null,
      sampleRate:
        typeof payload.sampleRate === "number" ? payload.sampleRate : null,
    });
  }
  return payload;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string; id: string }> }
) {
  const { token, id } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenResponse();
  }

  const sp = req.nextUrl.searchParams;
  const quality = sp.get("quality");
  const atmos = sp.get("atmos");
  const routePath = buildUpstreamStreamRoutePath(id, quality, atmos);

  try {
    const baseOrigin = getBaseUrl(req).replace(/\/+$/, "");
    const scopedBaseUrl = `${baseOrigin}/u/${encodeURIComponent(token)}`;

    const stream = await resolveStream({
      id,
      baseUrl: scopedBaseUrl,
      quality,
      atmos,
    });

    const isMaxRequested = normalizeQualityTier(quality) === "HI_RES_LOSSLESS";
    const isTidalLossless =
      stream.codec.toLowerCase() === "flac" ||
      stream.container.toLowerCase() === "flac";

    if (isMaxRequested && !isTidalLossless) {
      const losslessFallback = await resolveFromUpstreams<
        Record<string, unknown>
      >({
        kind: "stream",
        routePath,
        preferLossless: true,
      });
      if (losslessFallback) {
        return jsonResponse(enrichFallbackPayload(losslessFallback), {
          status: 200,
          cacheControl: CACHE_CONTROL.stream,
        });
      }
    }

    return jsonResponse(stream, {
      status: 200,
      cacheControl: CACHE_CONTROL.stream,
    });
  } catch (err) {
    const fallback = await resolveFromUpstreams<Record<string, unknown>>({
      kind: "stream",
      routePath,
    });
    if (fallback) {
      return jsonResponse(enrichFallbackPayload(fallback), {
        status: 200,
        cacheControl: CACHE_CONTROL.stream,
      });
    }

    return handleRouteError(err);
  }
}
