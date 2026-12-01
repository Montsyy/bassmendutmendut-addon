import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import {
  testConfiguredUpstreams,
  validateUpstreamAddons,
  type UpstreamAddon,
} from "@/lib/upstream-manager";
import { fetchLatestUpstreamsFromVercel } from "@/lib/vercel-sync";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function POST(req: Request) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  let body: { upstreams?: unknown; testSearch?: unknown } = {};
  const rawText = await req.text().catch(() => "");
  if (rawText.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawText);
      if (!parsed || typeof parsed !== "object") {
        return errorResponse(
          400,
          "invalid_request",
          "Request body must be a JSON object",
          ADMIN_CORS_HEADERS
        );
      }
      body = parsed as { upstreams?: unknown; testSearch?: unknown };
    } catch {
      return errorResponse(
        400,
        "invalid_json",
        "Request body must be valid JSON",
        ADMIN_CORS_HEADERS
      );
    }
  }

  let targetUpstreams: UpstreamAddon[];
  if (Array.isArray(body.upstreams)) {
    const { upstreams, invalidIndices } = validateUpstreamAddons(body.upstreams);
    if (invalidIndices.length > 0) {
      return errorResponse(
        400,
        "invalid_upstreams",
        `Invalid upstream configuration at index(es): ${invalidIndices.join(", ")}`,
        ADMIN_CORS_HEADERS
      );
    }
    targetUpstreams = upstreams;
  } else {
    const loaded = await fetchLatestUpstreamsFromVercel();
    targetUpstreams = loaded.upstreams;
  }

  const testSearch = body.testSearch === true;
  const results = await testConfiguredUpstreams(targetUpstreams, { testSearch });
  const checkedAt = results[0]?.checkedAt ?? new Date().toISOString();
  const healthy = results.filter((r) => r.status === "healthy").length;
  const unreachable = results.length - healthy;

  return jsonResponse(
    {
      ok: true,
      results,
      summary: {
        total: targetUpstreams.length,
        healthy,
        unreachable,
      },
      checkedAt,
    },
    {
      status: 200,
      cacheControl: "no-store",
      headers: ADMIN_CORS_HEADERS,
    }
  );
}
