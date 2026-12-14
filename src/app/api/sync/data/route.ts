import type { NextRequest } from "next/server";
import { checkPublicRateLimit, extractClientIp } from "@/lib/public-rate-limit";
import { getSyncKvClient } from "@/lib/sync-kv";
import {
  handleSyncDataGet,
  handleSyncDataPost,
  syncOptionsResponse,
  syncRateLimitedResponse,
} from "@/lib/sync-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return syncOptionsResponse();
}

export async function GET(req: NextRequest) {
  const rateLimit = checkPublicRateLimit(extractClientIp(req), "sync");
  if (!rateLimit.allowed) {
    return syncRateLimitedResponse(rateLimit.retryAfterSeconds);
  }

  return handleSyncDataGet(req, { getClient: getSyncKvClient });
}

export async function POST(req: NextRequest) {
  const rateLimit = checkPublicRateLimit(extractClientIp(req), "sync");
  if (!rateLimit.allowed) {
    return syncRateLimitedResponse(rateLimit.retryAfterSeconds);
  }

  return handleSyncDataPost(req, { getClient: getSyncKvClient });
}
