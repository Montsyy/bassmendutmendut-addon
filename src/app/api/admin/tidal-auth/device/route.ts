import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import { normalizeCountryCode } from "@/lib/tidal-pool";
import {
  fetchLatestAccountsFromVercel,
  mergeAccountIntoPool,
  sanitizeAccountForPreview,
  syncAccountsToVercel,
} from "@/lib/vercel-sync";

export const runtime = "nodejs";

const TIDAL_DEVICE_AUTH_URL =
  "https://auth.tidal.com/v1/oauth2/device_authorization";
const TIDAL_OAUTH_TOKEN_URL = "https://auth.tidal.com/v1/oauth2/token";
const TIDAL_SESSIONS_URL = "https://api.tidal.com/v1/sessions";
const DEVICE_FETCH_TIMEOUT_MS = 8000;

// Built-in Tidal Android Automotive Hi-Res Device Authorization client (tidalapi >= 0.8.8)
const DEFAULT_TIDAL_CLIENT_ID = "fX2JxdmntZWK0ixT";
const DEFAULT_TIDAL_CLIENT_SECRET =
  "1Nn9AfDAjxrgJFJbKNWLeAyKGVGmINuXPPLHVXAvxAg=";
const TIDAL_DEVICE_SCOPE = "r_usr w_usr w_sub";

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function readValidCountryCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(trimmed) ? trimmed : null;
}

function resolveTidalClientCredentials(body: Record<string, unknown>): {
  clientId: string;
  clientSecret: string;
} {
  const bodyClientId = readTrimmedString(body.clientId);
  const bodyClientSecret = readTrimmedString(body.clientSecret);
  if (bodyClientId && bodyClientSecret) {
    return { clientId: bodyClientId, clientSecret: bodyClientSecret };
  }

  const envClientId = readTrimmedString(process.env.TIDAL_CLIENT_ID);
  const envClientSecret = readTrimmedString(process.env.TIDAL_CLIENT_SECRET);
  if (envClientId && envClientSecret) {
    return { clientId: envClientId, clientSecret: envClientSecret };
  }

  return {
    clientId: DEFAULT_TIDAL_CLIENT_ID,
    clientSecret: DEFAULT_TIDAL_CLIENT_SECRET,
  };
}

function normalizeVerificationUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("https://")) {
    return trimmed;
  }
  if (trimmed.startsWith("http://")) {
    return `https://${trimmed.slice("http://".length)}`;
  }
  return `https://${trimmed}`;
}

async function fetchTidalSessionInfo(
  accessToken: string,
  signal: AbortSignal
): Promise<{
  countryCode: string | null;
  userId: string;
  username: string;
}> {
  try {
    const res = await fetch(TIDAL_SESSIONS_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return { countryCode: null, userId: "", username: "" };
    }
    const session = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!session || typeof session !== "object") {
      return { countryCode: null, userId: "", username: "" };
    }

    const countryCode = readValidCountryCode(session.countryCode);
    const rawUserId = session.userId ?? session.user_id;
    const userId =
      typeof rawUserId === "number" || typeof rawUserId === "string"
        ? String(rawUserId).trim()
        : "";
    const username = readTrimmedString(session.username);

    return { countryCode, userId, username };
  } catch {
    return { countryCode: null, userId: "", username: "" };
  }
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
    const { clientId } = resolveTidalClientCredentials(body);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEVICE_FETCH_TIMEOUT_MS);

    try {
      const params = new URLSearchParams({
        client_id: clientId,
        scope: TIDAL_DEVICE_SCOPE,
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

      const userCode = readTrimmedString(data.userCode);
      const rawComplete = readTrimmedString(data.verificationUriComplete);
      const rawUri = readTrimmedString(data.verificationUri);
      const verificationUri = normalizeVerificationUrl(
        rawUri || "https://link.tidal.com"
      );
      const verificationUriComplete = rawComplete
        ? normalizeVerificationUrl(rawComplete)
        : userCode
          ? `https://link.tidal.com/${encodeURIComponent(userCode)}`
          : verificationUri;

      return jsonResponse(
        {
          deviceCode: readTrimmedString(data.deviceCode),
          userCode,
          verificationUri,
          verificationUriComplete,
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
    const { clientId, clientSecret } = resolveTidalClientCredentials(body);
    const deviceCode = readTrimmedString(body.deviceCode);
    const explicitCountry = readValidCountryCode(body.countryCode);
    const autoSave = body.autoSave === true;

    if (!deviceCode) {
      return errorResponse(
        400,
        "invalid_request",
        "deviceCode is required for action=poll",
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
        scope: TIDAL_DEVICE_SCOPE,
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

        const rawMessage =
          readTrimmedString(data.error_description) ||
          readTrimmedString(data.userMessage) ||
          readTrimmedString(data.message) ||
          `Device token polling failed (${res.status})`;
        const message =
          oauthError === "invalid_client"
            ? `Tidal OAuth client error (invalid_client): ${rawMessage}`
            : rawMessage;
        return errorResponse(
          res.status >= 500 ? 502 : res.status === 401 ? 401 : 400,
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

      const accessToken = readTrimmedString(data.access_token);
      const userObj =
        data.user && typeof data.user === "object"
          ? (data.user as Record<string, unknown>)
          : null;

      let detectedCountry = readValidCountryCode(userObj?.countryCode);
      const rawTokenUserId = userObj
        ? userObj.userId ?? userObj.user_id
        : undefined;
      let userId =
        typeof rawTokenUserId === "number" || typeof rawTokenUserId === "string"
          ? String(rawTokenUserId).trim()
          : "";
      let username = userObj
        ? readTrimmedString(userObj.username) ||
          readTrimmedString(userObj.firstName)
        : "";

      if (accessToken && (!detectedCountry || !userId || !username)) {
        const sessionInfo = await fetchTidalSessionInfo(
          accessToken,
          controller.signal
        );
        if (!detectedCountry && sessionInfo.countryCode) {
          detectedCountry = sessionInfo.countryCode;
        }
        if (!userId && sessionInfo.userId) {
          userId = sessionInfo.userId;
        }
        if (!username && sessionInfo.username) {
          username = sessionInfo.username;
        }
      }

      const resolvedCountry = normalizeCountryCode(
        explicitCountry ?? detectedCountry
      );

      const accountId =
        readTrimmedString(body.id) ||
        (userId
          ? `tidal-${userId}`
          : username
            ? `tidal-${username}`
            : `account-${Date.now().toString(36)}`);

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
        clearTimeout(timer);
        try {
          const existing = await fetchLatestAccountsFromVercel();
          const merged = mergeAccountIntoPool(account, existing);
          totalAccounts = merged.length;
          mergedAccountsJson = JSON.stringify(
            merged.map(sanitizeAccountForPreview)
          );

          const syncResult = await syncAccountsToVercel(merged);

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
          // Staging mode (autoSave off) returns real credentials only to the authenticated admin
          // so the browser can hold several accounts in memory before one batch redeploy.
          account: autoSave ? sanitizeAccountForPreview(account) : account,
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
