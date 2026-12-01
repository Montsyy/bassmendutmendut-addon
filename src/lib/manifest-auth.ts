import { NextResponse } from "next/server";
import { CORS_HEADERS } from "@/lib/http";
import {
  isValidManifestToken,
  resolveAdminManifestKey,
} from "@/lib/manifest-token";

export { isValidManifestToken, resolveAdminManifestKey };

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
