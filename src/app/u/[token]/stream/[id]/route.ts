import { NextRequest } from "next/server";
import {
  CACHE_CONTROL,
  errorResponse,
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
import {
  parseUnifiedTrackId,
  raceWithLatencyBudget,
} from "@/lib/unified-bitchord";

export const runtime = "nodejs";
const STREAM_LATENCY_BUDGET_MS = 3_500;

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

    const streamPromise =
      parsed.source === "netease"
        ? resolveNetEaseStream({ id: parsed.id, quality })
        : parsed.source === "archive"
          ? resolveArchiveStream({ id: parsed.id, quality })
          : resolveStream({
              id: parsed.id,
              baseUrl: scopedBaseUrl,
              quality,
              atmos,
            });

    const stream = await raceWithLatencyBudget(
      streamPromise,
      STREAM_LATENCY_BUDGET_MS,
      "Stream resolution exceeded latency budget"
    );

    return jsonResponse(stream, {
      status: 200,
      cacheControl: CACHE_CONTROL.stream,
    });
  } catch (err) {
    const status =
      typeof (err as { status?: unknown })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    if (status === 404 || status === 502 || status === 503 || status === 504) {
      return errorResponse(
        404,
        "not_found",
        "Track unavailable or upstream latency too high"
      );
    }
    return handleRouteError(err);
  }
}
