import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import { normalizeCountryCode } from "@/lib/tidal-pool";
import { mergeAccountIntoPool, syncAccountsToVercel } from "@/lib/vercel-sync";

export const runtime = "nodejs";

const TIDAL_DEVICE_AUTH_URL =
  "https://auth.tidal.com/v1/oauth2/device_authorization";
const TIDAL_OAUTH_TOKEN_URL = "https://auth.tidal.com/v1/oauth2/token";
const DEVICE_FETCH_TIMEOUT_MS = 8000;

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeVerificationUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function POST(req: Request) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  let body: Record<string, unknown>;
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
    body = parsed as Record<string, unknown>;
  } catch {
    return errorResponse(
      400,
      "invalid_json",
      "Request body must be valid JSON",
      ADMIN_CORS_HEADERS
    );
  }

  const action = readTrimmedString(body.action);

  if (action === "start") {
    const clientId = readTrimmedString(body.clientId);
    if (!clientId) {
      return errorResponse(
        400,
        "invalid_request",
        "clientId is required for action=start",
        ADMIN_CORS_HEADERS
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEVICE_FETCH_TIMEOUT_MS);

    try {
      const params = new URLSearchParams({
        client_id: clientId,
        scope: "r_usr w_usr",
      });

      const res = await fetch(TIDAL_DEVICE_AUTH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
        signal: controller.signal,
        cache: "no-store",
      });

      const rawText = await res.text().catch(() => "");
      let data: Record<string, unknown> = {};
      if (rawText) {
        try {
          const parsed: unknown = JSON.parse(rawText);
          if (parsed && typeof parsed === "object") {
            data = parsed as Record<string, unknown>;
          }
        } catch {
          // non-JSON body
        }
      }

      if (!res.ok) {
        const message =
          readTrimmedString(data.error_description) ||
          readTrimmedString(data.userMessage) ||
          readTrimmedString(data.message) ||
          `Tidal device authorization failed (${res.status})`;
        return errorResponse(
          res.status >= 500 ? 502 : res.status,
          readTrimmedString(data.error) || "tidal_device_auth_error",
          message,
          ADMIN_CORS_HEADERS
        );
      }

      const rawComplete = readTrimmedString(data.verificationUriComplete);
      const rawUri = readTrimmedString(data.verificationUri);

      return jsonResponse(
        {
          deviceCode: readTrimmedString(data.deviceCode),
          userCode: readTrimmedString(data.userCode),
          verificationUri: normalizeVerificationUrl(
            rawUri || "https://link.tidal.com"
          ),
          verificationUriComplete: normalizeVerificationUrl(
            rawComplete || rawUri || "https://link.tidal.com"
          ),
          expiresIn:
            typeof data.expiresIn === "number" ? data.expiresIn : 300,
          interval: typeof data.interval === "number" ? data.interval : 2,
        },
        {
          status: 200,
          cacheControl: "no-store",
          headers: ADMIN_CORS_HEADERS,
        }
      );
    } catch (err) {
      const isAbort =
        err instanceof Error &&
        (err.name === "AbortError" || err.name === "TimeoutError");
      return errorResponse(
        isAbort ? 504 : 502,
        isAbort ? "upstream_timeout" : "tidal_device_auth_error",
        isAbort
          ? "Tidal device authorization request timed out"
          : err instanceof Error
            ? err.message
            : "Tidal device authorization failed",
        ADMIN_CORS_HEADERS
      );
    } finally {
      clearTimeout(timer);
    }
  }

  if (action === "poll") {
    const clientId = readTrimmedString(body.clientId);
    const clientSecret = readTrimmedString(body.clientSecret);
    const deviceCode = readTrimmedString(body.deviceCode);
    const countryCode = normalizeCountryCode(body.countryCode);
    const autoSave = body.autoSave === true;

    if (!clientId || !clientSecret || !deviceCode) {
      return errorResponse(
        400,
        "invalid_request",
        "clientId, clientSecret, and deviceCode are required for action=poll",
        ADMIN_CORS_HEADERS
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEVICE_FETCH_TIMEOUT_MS);

    try {
      const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        scope: "r_usr w_usr",
      });

      const res = await fetch(TIDAL_OAUTH_TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
        signal: controller.signal,
        cache: "no-store",
      });

      const rawText = await res.text().catch(() => "");
      let data: Record<string, unknown> = {};
      if (rawText) {
        try {
          const parsed: unknown = JSON.parse(rawText);
          if (parsed && typeof parsed === "object") {
            data = parsed as Record<string, unknown>;
          }
        } catch {
          // non-JSON body
        }
      }

      if (!res.ok) {
        const oauthError = readTrimmedString(data.error);
        if (
          oauthError === "authorization_pending" ||
          oauthError === "slow_down"
        ) {
          return jsonResponse(
            {
              status: "pending",
              ...(oauthError === "slow_down" ? { slowDown: true } : {}),
            },
            {
              status: 200,
              cacheControl: "no-store",
              headers: ADMIN_CORS_HEADERS,
            }
          );
        }

        const message =
          readTrimmedString(data.error_description) ||
          readTrimmedString(data.userMessage) ||
          readTrimmedString(data.message) ||
          `Device token polling failed (${res.status})`;
        return errorResponse(
          res.status >= 500 ? 502 : 400,
          oauthError || "device_poll_failed",
          message,
          ADMIN_CORS_HEADERS
        );
      }

      const refreshToken = readTrimmedString(data.refresh_token);
      if (!refreshToken) {
        return errorResponse(
          502,
          "tidal_device_auth_error",
          "Tidal OAuth response missing refresh_token",
          ADMIN_CORS_HEADERS
        );
      }

      const userObj =
        data.user && typeof data.user === "object"
          ? (data.user as Record<string, unknown>)
          : null;
      const resolvedCountry =
        readTrimmedString(body.countryCode) || !userObj?.countryCode
          ? countryCode
          : normalizeCountryCode(userObj.countryCode);

      const userId = userObj
        ? readTrimmedString(userObj.userId) ||
          readTrimmedString(userObj.user_id) ||
          String(userObj.userId ?? "")
        : "";
      const username = userObj
        ? readTrimmedString(userObj.username) ||
          readTrimmedString(userObj.firstName) ||
          ""
        : "";

      const accountId =
        readTrimmedString(body.id) ||
        (userId ? `tidal-${userId}` : `account-${Date.now().toString(36)}`);

      const account = {
        id: accountId,
        clientId,
        clientSecret,
        refreshToken,
        countryCode: resolvedCountry,
      };

      const accountSummary = {
        id: accountId,
        userId: userId || null,
        username: username || null,
        countryCode: resolvedCountry,
      };

      let savedToVercel = false;
      let redeployTriggered = false;
      let saveError: string | null = null;
      let totalAccounts = 0;
      let mergedAccountsJson: string | null = null;

      if (autoSave) {
        try {
          const merged = mergeAccountIntoPool(account);
          totalAccounts = merged.length;
          mergedAccountsJson = JSON.stringify(merged);

          const syncResult = await syncAccountsToVercel(
            merged,
            controller.signal
          );

          if (syncResult && syncResult.ok) {
            savedToVercel = true;
            redeployTriggered = syncResult.redeployTriggered;
          } else if (syncResult && !syncResult.ok) {
            saveError = syncResult.message;
          } else {
            saveError =
              "VERCEL_TOKEN or VERCEL_PROJECT_ID not configured on server.";
          }
        } catch (syncErr) {
          saveError =
            syncErr instanceof Error
              ? syncErr.message
              : "Failed to sync to Vercel.";
        }
      }

      return jsonResponse(
        {
          status: "authorized",
          account,
          accountSummary,
          ...(autoSave
            ? {
                savedToVercel,
                redeployTriggered,
                totalAccounts,
                ...(saveError ? { saveError } : {}),
                ...(mergedAccountsJson && !savedToVercel
                  ? { mergedAccountsJson }
                  : {}),
              }
            : {}),
        },
        {
          status: 200,
          cacheControl: "no-store",
          headers: ADMIN_CORS_HEADERS,
        }
      );
    } catch (err) {
      const isAbort =
        err instanceof Error &&
        (err.name === "AbortError" || err.name === "TimeoutError");
      return errorResponse(
        isAbort ? 504 : 502,
        isAbort ? "upstream_timeout" : "tidal_device_auth_error",
        isAbort
          ? "Tidal device token poll timed out"
          : err instanceof Error
            ? err.message
            : "Tidal device token poll failed",
        ADMIN_CORS_HEADERS
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return errorResponse(
    400,
    "invalid_request",
    'Invalid action. Expected "start" or "poll".',
    ADMIN_CORS_HEADERS
  );
}
