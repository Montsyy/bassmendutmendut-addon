import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import {
  coerceTidalAccount,
  invalidateAccountToken,
  parseRetryAfter,
  probeAccountOAuthToken,
  type TidalAccountConfig,
} from "@/lib/tidal-pool";
import { fetchLatestAccountsFromVercel } from "@/lib/vercel-sync";

export const runtime = "nodejs";

type HealthStatus =
  | "healthy"
  | "rate_limited"
  | "expired"
  | "error"
  | "timeout";

interface AccountHealthResult {
  index: number;
  label: string;
  countryCode: string;
  status: HealthStatus;
  httpStatus: number | null;
  latencyMs: number;
  detail: string;
}

interface HealthSummary {
  total: number;
  healthy: number;
  rateLimited: number;
  expired: number;
  error: number;
  checkedAt: string;
}

const PROBE_TIMEOUT_MS = 4000;
const PROBE_TRACK_ID = "251380837";

function buildSummary(results: AccountHealthResult[]): HealthSummary {
  let healthy = 0;
  let rateLimited = 0;
  let expired = 0;
  let error = 0;

  for (const r of results) {
    if (r.status === "healthy") healthy += 1;
    else if (r.status === "rate_limited") rateLimited += 1;
    else if (r.status === "expired") expired += 1;
    else error += 1; // counts both "error" and "timeout"
  }

  return {
    total: results.length,
    healthy,
    rateLimited,
    expired,
    error,
    checkedAt: new Date().toISOString(),
  };
}

async function probeSingleAccount(
  account: TidalAccountConfig,
  index: number
): Promise<AccountHealthResult> {
  const startMs = Date.now();
  const oauth = await probeAccountOAuthToken(account, PROBE_TIMEOUT_MS);

  if (!oauth.ok) {
    return {
      index,
      label: account.id,
      countryCode: account.countryCode,
      status: oauth.kind,
      httpStatus: oauth.httpStatus,
      latencyMs: oauth.latencyMs,
      detail: oauth.detail,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const url = `https://api.tidal.com/v1/tracks/${PROBE_TRACK_ID}?countryCode=${encodeURIComponent(
      account.countryCode
    )}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${oauth.accessToken}`,
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    const latencyMs = Math.max(0, Date.now() - startMs);

    if (res.ok) {
      let detail = "OK";
      try {
        const data = (await res.json()) as {
          audioQuality?: string;
          mediaMetadata?: { tags?: string[] };
        };
        const tags = Array.isArray(data.mediaMetadata?.tags)
          ? data.mediaMetadata.tags.filter((t) => typeof t === "string")
          : [];
        const tier =
          tags.length > 0
            ? tags.join(", ")
            : typeof data.audioQuality === "string" && data.audioQuality
              ? data.audioQuality
              : "";
        if (tier) {
          detail = `OK (${tier})`;
        }
      } catch {
        // Ignore JSON parse errors on 200 OK
      }

      return {
        index,
        label: account.id,
        countryCode: account.countryCode,
        status: "healthy",
        httpStatus: res.status,
        latencyMs,
        detail,
      };
    }

    const bodyText = await res.text().catch(() => "");
    let apiDetail = `Tidal API HTTP ${res.status}`;
    if (bodyText) {
      try {
        const parsed = JSON.parse(bodyText) as {
          userMessage?: string;
          message?: string;
          subStatus?: number;
        };
        const msg = parsed.userMessage || parsed.message;
        if (typeof msg === "string" && msg.trim()) {
          apiDetail = parsed.subStatus
            ? `${msg.trim()} (subStatus ${parsed.subStatus})`
            : msg.trim();
        }
      } catch {
        // Ignore non-JSON error body
      }
    }

    if (res.status === 429) {
      const retryAfter = parseRetryAfter(res.headers.get("retry-after"));
      return {
        index,
        label: account.id,
        countryCode: account.countryCode,
        status: "rate_limited",
        httpStatus: 429,
        latencyMs,
        detail: retryAfter
          ? `${apiDetail} (Retry-After: ${retryAfter}s)`
          : apiDetail,
      };
    }

    if (res.status === 401) {
      await invalidateAccountToken(account);
      return {
        index,
        label: account.id,
        countryCode: account.countryCode,
        status: "expired",
        httpStatus: 401,
        latencyMs,
        detail: apiDetail,
      };
    }

    return {
      index,
      label: account.id,
      countryCode: account.countryCode,
      status: "error",
      httpStatus: res.status,
      latencyMs,
      detail: apiDetail,
    };
  } catch (err) {
    const latencyMs = Math.max(0, Date.now() - startMs);
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError");

    return {
      index,
      label: account.id,
      countryCode: account.countryCode,
      status: isAbort ? "timeout" : "error",
      httpStatus: null,
      latencyMs,
      detail: isAbort
        ? `Tidal API probe timed out after ${PROBE_TIMEOUT_MS}ms`
        : err instanceof Error
          ? err.message
          : "Tidal API probe failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function POST(req: Request) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  let body: { mode?: unknown; accounts?: unknown } = {};
  try {
    const text = await req.text();
    if (text.trim()) {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object") {
        body = parsed as { mode?: unknown; accounts?: unknown };
      }
    }
  } catch {
    return errorResponse(
      400,
      "invalid_json",
      "Request body must be valid JSON",
      ADMIN_CORS_HEADERS
    );
  }

  if (body.mode === "verify-password") {
    return jsonResponse(
      {
        summary: buildSummary([]),
        results: [],
      },
      {
        status: 200,
        cacheControl: "no-store",
        headers: ADMIN_CORS_HEADERS,
      }
    );
  }

  let accounts: TidalAccountConfig[];
  if (Array.isArray(body.accounts) && body.accounts.length > 0) {
    accounts = body.accounts
      .map((item, idx) => coerceTidalAccount(item, `account-${idx + 1}`))
      .filter((acc): acc is TidalAccountConfig => acc !== null);
  } else {
    accounts = await fetchLatestAccountsFromVercel();
  }

  if (accounts.length === 0) {
    return jsonResponse(
      {
        summary: buildSummary([]),
        results: [],
      },
      {
        status: 200,
        cacheControl: "no-store",
        headers: ADMIN_CORS_HEADERS,
      }
    );
  }

  const settled = await Promise.allSettled(
    accounts.map((account, index) => probeSingleAccount(account, index))
  );

  const results: AccountHealthResult[] = settled.map((item, index) => {
    if (item.status === "fulfilled") {
      return item.value;
    }
    const acc = accounts[index];
    return {
      index,
      label: acc.id,
      countryCode: acc.countryCode,
      status: "error",
      httpStatus: null,
      latencyMs: 0,
      detail:
        item.reason instanceof Error
          ? item.reason.message
          : "Unexpected probe failure",
    };
  });

  return jsonResponse(
    {
      summary: buildSummary(results),
      results,
    },
    {
      status: 200,
      cacheControl: "no-store",
      headers: ADMIN_CORS_HEADERS,
    }
  );
}
