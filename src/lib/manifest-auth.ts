import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { CORS_HEADERS } from "@/lib/http";

const MANIFEST_KEY_CONTEXT = "bassnyamendutmendut-manifest-v1";

/**
 * Resolves the active Admin Manifest Key from `ADMIN_MANIFEST_KEY`, or
 * deterministically via HMAC-SHA256 from `ADMIN_PASSWORD` if unset.
 * Returns null if neither secret is configured (fail-closed).
 */
export function resolveAdminManifestKey(): {
  key: string;
  source: "env" | "derived";
} | null {
  const explicit = process.env.ADMIN_MANIFEST_KEY?.trim();
  if (explicit) {
    return { key: explicit, source: "env" };
  }

  const adminPassword = process.env.ADMIN_PASSWORD?.trim();
  if (!adminPassword) {
    return null;
  }

  const derived = createHmac("sha256", adminPassword)
    .update(MANIFEST_KEY_CONTEXT, "utf8")
    .digest("hex")
    .slice(0, 32);

  return { key: derived, source: "derived" };
}

/**
 * Constant-time validation of a route `[token]` parameter against the
 * configured or derived Admin Manifest Key.
 */
export function isValidManifestToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const resolved = resolveAdminManifestKey();
  if (!resolved) return false;

  const expectedBuf = Buffer.from(resolved.key, "utf8");
  const providedBuf = Buffer.from(token, "utf8");
  if (expectedBuf.byteLength !== providedBuf.byteLength) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Standard 403 Forbidden response for unauthenticated / invalid BitChord routes.
 */
export function privateAddonForbiddenResponse(): NextResponse {
  return NextResponse.json(
    { error: "Private addon. Admin access only." },
    {
      status: 403,
      headers: {
        ...CORS_HEADERS,
        "Cache-Control": "no-store",
      },
    }
  );
}

/**
 * Empty-body 403 Forbidden response for HEAD requests on protected BitChord routes.
 */
export function privateAddonForbiddenHeadResponse(): NextResponse {
  return new NextResponse(null, {
    status: 403,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
