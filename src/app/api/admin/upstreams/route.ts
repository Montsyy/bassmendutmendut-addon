import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import { validateUpstreamAddons } from "@/lib/upstream-manager";
import {
  fetchLatestUpstreamsFromVercel,
  getMissingVercelConfig,
  syncUpstreamsToVercel,
} from "@/lib/vercel-sync";

export const runtime = "nodejs";

const UPSTREAM_CORS_HEADERS: Record<string, string> = {
  ...ADMIN_CORS_HEADERS,
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
};

export async function OPTIONS() {
  return optionsResponse(UPSTREAM_CORS_HEADERS);
}

export async function GET(req: Request) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  const { upstreams, source } = await fetchLatestUpstreamsFromVercel();

  return jsonResponse(
    {
      ok: true,
      upstreams,
      source,
    },
    {
      status: 200,
      cacheControl: "no-store",
      headers: UPSTREAM_CORS_HEADERS,
    }
  );
}

export async function PUT(req: Request) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  let body: { upstreams?: unknown };
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object") {
      return errorResponse(
        400,
        "invalid_request",
        "Request body must be a JSON object",
        UPSTREAM_CORS_HEADERS
      );
    }
    body = parsed as { upstreams?: unknown };
  } catch {
    return errorResponse(
      400,
      "invalid_json",
      "Request body must be valid JSON",
      UPSTREAM_CORS_HEADERS
    );
  }

  if (!Array.isArray(body.upstreams)) {
    return errorResponse(
      400,
      "invalid_request",
      "upstreams array is required",
      UPSTREAM_CORS_HEADERS
    );
  }

  const { upstreams, invalidIndices } = validateUpstreamAddons(body.upstreams);
  if (invalidIndices.length > 0) {
    return errorResponse(
      400,
      "invalid_upstreams",
      `Invalid upstream configuration at index(es): ${invalidIndices.join(", ")}`,
      UPSTREAM_CORS_HEADERS
    );
  }

  const missing = getMissingVercelConfig();
  if (missing.length > 0) {
    return jsonResponse(
      {
        ok: false,
        error: "vercel_unconfigured",
        message: `Automatic Vercel sync is unavailable because ${missing.join(
          " and "
        )} ${missing.length > 1 ? "are" : "is"} not configured on the server.`,
        fallbackJson: JSON.stringify(upstreams),
        upstreams,
      },
      {
        status: 503,
        cacheControl: "no-store",
        headers: UPSTREAM_CORS_HEADERS,
      }
    );
  }

  try {
    const result = await syncUpstreamsToVercel(upstreams);
    if (!result) {
      return jsonResponse(
        {
          ok: false,
          error: "vercel_unconfigured",
          message: "Vercel sync configuration became unavailable",
          fallbackJson: JSON.stringify(upstreams),
          upstreams,
        },
        {
          status: 503,
          cacheControl: "no-store",
          headers: UPSTREAM_CORS_HEADERS,
        }
      );
    }

    if (!result.ok) {
      return errorResponse(
        502,
        "vercel_sync_failed",
        result.message,
        UPSTREAM_CORS_HEADERS
      );
    }

    return jsonResponse(
      {
        ok: true,
        message: result.message,
        deploymentId: result.deploymentId,
        ...(result.deploymentId
          ? {
              deploymentUrl: `https://vercel.com/deployments/${result.deploymentId}`,
            }
          : {}),
        upstreams,
      },
      {
        status: 200,
        cacheControl: "no-store",
        headers: UPSTREAM_CORS_HEADERS,
      }
    );
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError");
    return errorResponse(
      isAbort ? 504 : 502,
      isAbort ? "upstream_timeout" : "vercel_sync_failed",
      isAbort
        ? "Vercel API request timed out"
        : err instanceof Error
          ? err.message
          : "Vercel sync failed",
      UPSTREAM_CORS_HEADERS
    );
  }
}
