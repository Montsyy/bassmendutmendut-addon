import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import type { TidalAccountConfig } from "@/lib/tidal-pool";
import { validateUpstreamAddons } from "@/lib/upstream-manager";
import {
  fetchLatestAccountsFromVercel,
  getMissingVercelConfig,
  mergeAccountIntoPool,
  removeAccountsFromPool,
  sanitizeAccountForPreview,
  syncAccountsToVercel,
  syncUpstreamsToVercel,
  validateAccounts,
} from "@/lib/vercel-sync";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function POST(req: Request) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  let body: {
    accounts?: unknown;
    removeIds?: unknown;
    merge?: unknown;
    upstreams?: unknown;
  };
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object") {
      return errorResponse(
        400,
        "invalid_request",
        "Request body must be a JSON object",
        ADMIN_CORS_HEADERS
      );
    }
    body = parsed as {
      accounts?: unknown;
      removeIds?: unknown;
      merge?: unknown;
      upstreams?: unknown;
    };
  } catch {
    return errorResponse(
      400,
      "invalid_json",
      "Request body must be valid JSON",
      ADMIN_CORS_HEADERS
    );
  }

  if (
    Array.isArray(body.upstreams) &&
    !Array.isArray(body.accounts) &&
    !Array.isArray(body.removeIds)
  ) {
    const { upstreams, invalidIndices } = validateUpstreamAddons(body.upstreams);
    if (invalidIndices.length > 0) {
      return errorResponse(
        400,
        "invalid_upstreams",
        `Invalid upstream configuration at index(es): ${invalidIndices.join(", ")}`,
        ADMIN_CORS_HEADERS
      );
    }

    const missing = getMissingVercelConfig();
    if (missing.length > 0) {
      return jsonResponse(
        {
          ok: false,
          error: "vercel_unconfigured",
          code: "vercel_unconfigured",
          message: `Automatic Vercel sync is unavailable because ${missing.join(
            " and "
          )} ${missing.length > 1 ? "are" : "is"} not configured on the server.`,
          fallbackJson: JSON.stringify(upstreams),
          upstreams,
        },
        {
          status: 503,
          cacheControl: "no-store",
          headers: ADMIN_CORS_HEADERS,
        }
      );
    }

    const result = await syncUpstreamsToVercel(upstreams);
    if (!result) {
      return errorResponse(
        503,
        "vercel_unconfigured",
        "Vercel sync configuration became unavailable",
        ADMIN_CORS_HEADERS
      );
    }
    if (!result.ok) {
      return errorResponse(
        502,
        "vercel_sync_failed",
        result.message,
        ADMIN_CORS_HEADERS
      );
    }

    return jsonResponse(
      {
        ...result,
        upstreams,
      },
      {
        status: 200,
        cacheControl: "no-store",
        headers: ADMIN_CORS_HEADERS,
      }
    );
  }

  const rawAccounts = Array.isArray(body.accounts) ? body.accounts : [];
  const removeIds = Array.isArray(body.removeIds)
    ? body.removeIds
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter((id) => id.length > 0)
    : [];
  const shouldMerge = body.merge === true || removeIds.length > 0;

  if (!Array.isArray(body.accounts) && removeIds.length === 0) {
    return errorResponse(
      400,
      "invalid_request",
      "accounts array or removeIds array is required",
      ADMIN_CORS_HEADERS
    );
  }

  const { accounts: validatedAccounts, invalidIndices } =
    validateAccounts(rawAccounts);

  if (invalidIndices.length > 0) {
    return errorResponse(
      400,
      "invalid_accounts",
      `Invalid account configuration at index(es): ${invalidIndices.join(", ")}`,
      ADMIN_CORS_HEADERS
    );
  }

  let targetAccounts: TidalAccountConfig[];
  if (shouldMerge) {
    let pool = await fetchLatestAccountsFromVercel();
    if (removeIds.length > 0) {
      pool = removeAccountsFromPool(removeIds, pool);
    }
    for (const acc of validatedAccounts) {
      pool = mergeAccountIntoPool(acc, pool);
    }
    targetAccounts = pool;
  } else {
    targetAccounts = validatedAccounts;
  }

  const missing = getMissingVercelConfig();
  if (missing.length > 0) {
    return jsonResponse(
      {
        error: "vercel_unconfigured",
        code: "vercel_unconfigured",
        message: `Automatic Vercel sync is unavailable because ${missing.join(
          " and "
        )} ${missing.length > 1 ? "are" : "is"} not configured on the server.`,
        tidalAccountsJson: JSON.stringify(targetAccounts),
        instructions: {
          envKey: "TIDAL_ACCOUNTS",
          targets: ["production", "preview"],
          sanitizedPreview: targetAccounts.map(sanitizeAccountForPreview),
          steps: [
            "Open your Vercel project -> Settings -> Environment Variables.",
            "Set TIDAL_ACCOUNTS to the JSON array of your Tidal accounts for Production and Preview.",
            "Trigger a new deployment in Vercel for the updated environment variable to take effect.",
          ],
        },
      },
      {
        status: 503,
        cacheControl: "no-store",
        headers: ADMIN_CORS_HEADERS,
      }
    );
  }

  try {
    const result = await syncAccountsToVercel(targetAccounts);

    if (!result) {
      return errorResponse(
        503,
        "vercel_unconfigured",
        "Vercel sync configuration became unavailable",
        ADMIN_CORS_HEADERS
      );
    }

    if (!result.ok) {
      return errorResponse(
        502,
        "vercel_sync_failed",
        result.message,
        ADMIN_CORS_HEADERS
      );
    }

    return jsonResponse(result, {
      status: 200,
      cacheControl: "no-store",
      headers: ADMIN_CORS_HEADERS,
    });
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
      ADMIN_CORS_HEADERS
    );
  }
}
