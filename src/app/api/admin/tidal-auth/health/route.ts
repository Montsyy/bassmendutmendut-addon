import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import {
  buildProbeSummary,
  coerceTidalAccount,
  probeAccountsPool,
  type AccountProbeStatus,
  type TidalAccountConfig,
} from "@/lib/tidal-pool";
import { fetchLatestAccountsFromVercel } from "@/lib/vercel-sync";

export const runtime = "nodejs";

interface AdminAccountHealthResult {
  index: number;
  label: string;
  countryCode: string;
  status: AccountProbeStatus;
  httpStatus: number | null;
  latencyMs: number;
  detail: string;
}

const PROBE_TIMEOUT_MS = 4000;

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
        summary: buildProbeSummary([]),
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

  const { summary, results: rawResults } = await probeAccountsPool(
    accounts,
    PROBE_TIMEOUT_MS
  );

  const results: AdminAccountHealthResult[] = rawResults.map((r) => ({
    index: r.index,
    label: r.id,
    countryCode: r.countryCode,
    status: r.status,
    httpStatus: r.httpStatus,
    latencyMs: r.latencyMs,
    detail: r.detail,
  }));

  return jsonResponse(
    {
      summary,
      results,
    },
    {
      status: 200,
      cacheControl: "no-store",
      headers: ADMIN_CORS_HEADERS,
    }
  );
}
