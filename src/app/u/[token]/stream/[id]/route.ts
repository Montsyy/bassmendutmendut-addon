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
import { resolveStream } from "@/lib/tidal-client";
import { resolveFromUpstreams } from "@/lib/upstream-manager";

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

  try {
    const baseOrigin = getBaseUrl(req).replace(/\/+$/, "");
    const scopedBaseUrl = `${baseOrigin}/u/${encodeURIComponent(token)}`;

    const stream = await resolveStream({
      id,
      baseUrl: scopedBaseUrl,
      quality,
      atmos,
    });

    return jsonResponse(stream, {
      status: 200,
      cacheControl: CACHE_CONTROL.stream,
    });
  } catch (err) {
    const fallbackParams = new URLSearchParams();
    if (quality) fallbackParams.set("quality", quality);
    if (atmos) fallbackParams.set("atmos", atmos);
    const qs = fallbackParams.toString();
    const routePath = qs
      ? `/stream/${encodeURIComponent(id)}?${qs}`
      : `/stream/${encodeURIComponent(id)}`;

    const fallback = await resolveFromUpstreams({
      kind: "stream",
      routePath,
    });
    if (fallback) {
      return jsonResponse(fallback.data, {
        status: 200,
        cacheControl: CACHE_CONTROL.stream,
      });
    }

    return handleRouteError(err);
  }
}
