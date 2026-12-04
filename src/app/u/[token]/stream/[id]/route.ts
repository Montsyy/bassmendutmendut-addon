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
import { resolveArchiveStream } from "@/lib/providers/archive";
import { resolveNetEaseStream } from "@/lib/providers/netease";
import { resolveStream } from "@/lib/tidal-client";
import { parseUnifiedTrackId } from "@/lib/unified-bitchord";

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

  try {
    const sp = req.nextUrl.searchParams;
    const quality = sp.get("quality");
    const atmos = sp.get("atmos");
    const baseOrigin = getBaseUrl(req).replace(/\/+$/, "");
    const scopedBaseUrl = `${baseOrigin}/u/${encodeURIComponent(token)}`;

    const parsed = parseUnifiedTrackId(id);

    const stream =
      parsed.source === "netease"
        ? await resolveNetEaseStream({ id: parsed.id, quality })
        : parsed.source === "archive"
          ? await resolveArchiveStream({ id: parsed.id, quality })
          : await resolveStream({
              id: parsed.id,
              baseUrl: scopedBaseUrl,
              quality,
              atmos,
            });

    return jsonResponse(stream, {
      status: 200,
      cacheControl: CACHE_CONTROL.stream,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
