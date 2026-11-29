import { NextRequest } from "next/server";
import { CACHE_CONTROL, jsonResponse, optionsResponse } from "@/lib/http";
import { getBaseUrl } from "@/lib/origin";
import { getPoolStatus } from "@/lib/tidal-pool";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(req: NextRequest) {
  const origin = getBaseUrl(req);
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
        version: "1.0.0",
      },
      origin,
      manifestUrl: `${origin}/manifest.json`,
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
      cacheControl: CACHE_CONTROL.status,
    }
  );
}
