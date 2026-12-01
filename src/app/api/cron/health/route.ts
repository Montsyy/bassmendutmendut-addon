import { errorResponse, jsonResponse } from "@/lib/http";
import { getPublicPoolHealth } from "@/lib/public-health";
import { APP_VERSION } from "@/lib/version";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return errorResponse(401, "unauthorized", "Invalid cron authorization");
    }
  }

  const health = await getPublicPoolHealth({ forceRefresh: true });

  return jsonResponse(
    {
      ok: true,
      version: APP_VERSION,
      summary: health.summary,
      upstreams: health.upstreams ?? {
        total: 0,
        enabled: 0,
        healthy: 0,
        unreachable: 0,
        lastCheckedAt: null,
      },
    },
    {
      status: 200,
      cacheControl: "no-store",
    }
  );
}
