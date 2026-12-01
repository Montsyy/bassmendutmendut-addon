import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import { discoverUpstreams } from "@/lib/upstream-manager";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function POST(req: Request) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  let body: { rawInput?: unknown };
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
    body = parsed as { rawInput?: unknown };
  } catch {
    return errorResponse(
      400,
      "invalid_json",
      "Request body must be valid JSON",
      ADMIN_CORS_HEADERS
    );
  }

  if (typeof body.rawInput !== "string") {
    return errorResponse(
      400,
      "invalid_request",
      "rawInput string is required",
      ADMIN_CORS_HEADERS
    );
  }

  const { discovered, totalExtracted } = await discoverUpstreams(body.rawInput);

  return jsonResponse(
    {
      ok: true,
      discovered,
      totalExtracted,
    },
    {
      status: 200,
      cacheControl: "no-store",
      headers: ADMIN_CORS_HEADERS,
    }
  );
}
