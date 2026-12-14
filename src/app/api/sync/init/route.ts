import type { NextRequest } from "next/server";
import { checkPublicRateLimit, extractClientIp } from "@/lib/public-rate-limit";
import { getSyncKvClient } from "@/lib/sync-kv";
import {
  handleSyncInit,
  syncOptionsResponse,
  syncRateLimitedResponse,
} from "@/lib/sync-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return syncOptionsResponse();
}

export async function POST(req: NextRequest) {
  const rateLimit = checkPublicRateLimit(extractClientIp(req), "sync-init");
  if (!rateLimit.allowed) {
    return syncRateLimitedResponse(rateLimit.retryAfterSeconds);
  }

  return handleSyncInit(req, { getClient: getSyncKvClient });
}
