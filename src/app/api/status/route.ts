import { NextRequest } from "next/server";
import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { jsonResponse, optionsResponse } from "@/lib/http";
import { resolveAdminManifestKey } from "@/lib/manifest-auth";
import { getBaseUrl } from "@/lib/origin";
import { getPoolStatus } from "@/lib/tidal-pool";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function GET(req: NextRequest) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  const origin = getBaseUrl(req).replace(/\/+$/, "");
  const resolved = resolveAdminManifestKey();
  const baseUrl = resolved
    ? `${origin}/u/${encodeURIComponent(resolved.key)}`
    : origin;
  const manifestUrl = `${baseUrl}/manifest.json`;
  const pool = getPoolStatus();

  const status =
    pool.configuredCount === 0
      ? "unconfigured"
      : pool.healthyCount > 0
        ? "operational"
        : "degraded";

  return jsonResponse(
    {
      status,
      addon: {
        id: "tech.mendut.bassnyamendutmendut",
        name: "bassnyamendutmendut",
        version: "5.2.0",
      },
      origin,
      baseUrl,
      manifestUrl,
      accounts: {
        configured: pool.configuredCount,
        healthy: pool.healthyCount,
        inCooldown: pool.inCooldownCount,
        list: pool.accounts,
      },
      cacheBackend: pool.cacheBackend,
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      cacheControl: "no-store",
      headers: ADMIN_CORS_HEADERS,
    }
  );
}
