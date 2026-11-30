import { createHash, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export const ADMIN_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-admin-password",
  "Cache-Control": "no-store",
};

/**
 * Validates the `x-admin-password` request header against `process.env.ADMIN_PASSWORD`
 * using constant-time comparison over equal-length SHA-256 digests.
 * Returns a NextResponse (503 or 401) on failure, or null when authorized.
 */
export function requireAdminAuth(req: Request): NextResponse | null {
  const configured = process.env.ADMIN_PASSWORD?.trim();
  if (!configured) {
    return errorResponse(
      503,
      "admin_unconfigured",
      "ADMIN_PASSWORD is not configured on the server",
      ADMIN_CORS_HEADERS
    );
  }

  const provided = req.headers.get("x-admin-password") ?? "";
  if (!provided) {
    return errorResponse(
      401,
      "unauthorized",
      "Invalid or missing x-admin-password",
      ADMIN_CORS_HEADERS
    );
  }

  const expectedHash = sha256Digest(configured);
  const providedHash = sha256Digest(provided);
  if (!timingSafeEqual(expectedHash, providedHash)) {
    return errorResponse(
      401,
      "unauthorized",
      "Invalid or missing x-admin-password",
      ADMIN_CORS_HEADERS
    );
  }

  return null;
}
