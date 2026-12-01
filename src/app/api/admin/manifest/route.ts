import { NextRequest } from "next/server";
import { ADMIN_CORS_HEADERS, requireAdminAuth } from "@/lib/admin-auth";
import { errorResponse, jsonResponse, optionsResponse } from "@/lib/http";
import { resolveAdminManifestKey } from "@/lib/manifest-auth";
import { getBaseUrl } from "@/lib/origin";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse(ADMIN_CORS_HEADERS);
}

export async function GET(req: NextRequest) {
  const authError = requireAdminAuth(req);
  if (authError) return authError;

  const resolved = resolveAdminManifestKey();
  if (!resolved) {
    return errorResponse(
      503,
      "admin_unconfigured",
      "Neither ADMIN_MANIFEST_KEY nor ADMIN_PASSWORD is configured on the server",
      ADMIN_CORS_HEADERS
    );
  }

  const origin = getBaseUrl(req).replace(/\/+$/, "");
  const encodedKey = encodeURIComponent(resolved.key);
  const baseUrl = `${origin}/u/${encodedKey}`;
  const manifestUrl = `${baseUrl}/manifest.json`;
  const neteaseBaseUrl = `${baseUrl}/netease`;
  const neteaseManifestUrl = `${neteaseBaseUrl}/manifest.json`;
  const neteaseStreamBaseUrl = `${neteaseBaseUrl}/stream`;
  const archiveBaseUrl = `${baseUrl}/archive`;
  const archiveManifestUrl = `${archiveBaseUrl}/manifest.json`;
  const archiveStreamBaseUrl = `${archiveBaseUrl}/stream`;

  return jsonResponse(
    {
      name: "bassnyamendutmendut",
      version: "5.5.0",
      origin,
      manifestKey: resolved.key,
      baseUrl,
      manifestUrl,
      searchUrl: `${baseUrl}/search`,
      streamBaseUrl: `${baseUrl}/stream`,
      neteaseBaseUrl,
      neteaseManifestUrl,
      neteaseStreamBaseUrl,
      archiveBaseUrl,
      archiveManifestUrl,
      archiveStreamBaseUrl,
      keySource: resolved.source,
    },
    {
      status: 200,
      cacheControl: "no-store",
      headers: ADMIN_CORS_HEADERS,
    }
  );
}
