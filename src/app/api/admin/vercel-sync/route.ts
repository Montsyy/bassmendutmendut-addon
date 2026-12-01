import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import type { TidalAccountConfig } from "@/lib/tidal-pool";
import {
  fetchLatestAccountsFromVercel,
  getMissingVercelConfig,
  mergeAccountIntoPool,
  removeAccountsFromPool,
  sanitizeAccountForPreview,
  syncSettingsToVercel,
  validateAccounts,
  validateNetEaseApiUrl,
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
    neteaseApiUrl?: unknown;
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
      neteaseApiUrl?: unknown;
    };
  } catch {
    return errorResponse(
      400,
      "invalid_json",
      "Request body must be valid JSON",
      ADMIN_CORS_HEADERS
    );
  }

  const hasAccountsArray = Array.isArray(body.accounts);
  const rawAccounts = hasAccountsArray ? (body.accounts as unknown[]) : [];
  const removeIds = Array.isArray(body.removeIds)
    ? body.removeIds
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter((id) => id.length > 0)
    : [];
  const shouldMerge = body.merge === true || removeIds.length > 0;
  const hasNetEaseField = body.neteaseApiUrl !== undefined;

  if (!hasAccountsArray && removeIds.length === 0 && !hasNetEaseField) {
    return errorResponse(
      400,
      "invalid_request",
      "accounts array, removeIds array, or neteaseApiUrl is required",
      ADMIN_CORS_HEADERS
    );
  }

  let validatedNetEaseUrl: string | undefined;
  if (hasNetEaseField) {
    const urlCheck = validateNetEaseApiUrl(body.neteaseApiUrl);
    if (!urlCheck.ok) {
      return errorResponse(
        400,
        "invalid_netease_url",
        urlCheck.error,
        ADMIN_CORS_HEADERS
      );
    }
    validatedNetEaseUrl = urlCheck.value;
  }

  let targetAccounts: TidalAccountConfig[] | undefined;
  if (hasAccountsArray || removeIds.length > 0) {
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
        ...(targetAccounts !== undefined
          ? { tidalAccountsJson: JSON.stringify(targetAccounts) }
          : {}),
        ...(validatedNetEaseUrl !== undefined
          ? { neteaseApiUrl: validatedNetEaseUrl }
          : {}),
        instructions: {
          envKey:
            targetAccounts !== undefined ? "TIDAL_ACCOUNTS" : "NETEASE_API_URL",
          targets: ["production", "preview"],
          ...(targetAccounts !== undefined
            ? { sanitizedPreview: targetAccounts.map(sanitizeAccountForPreview) }
            : {}),
          steps: [
            "Open your Vercel project -> Settings -> Environment Variables.",
            ...(targetAccounts !== undefined
              ? [
                  "Set TIDAL_ACCOUNTS to the JSON array of your Tidal accounts for Production and Preview.",
                ]
              : []),
            ...(validatedNetEaseUrl !== undefined
              ? [
                  "Set NETEASE_API_URL to your NeteaseCloudMusicApi base URL (or remove it for Direct public mode).",
                ]
              : []),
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
    const result = await syncSettingsToVercel({
      ...(targetAccounts !== undefined ? { accounts: targetAccounts } : {}),
      ...(validatedNetEaseUrl !== undefined
        ? { neteaseApiUrl: validatedNetEaseUrl }
        : {}),
    });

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
