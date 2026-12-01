import { NextRequest } from "next/server";
import { headResponse, jsonResponse, optionsResponse } from "@/lib/http";
import {
  isValidManifestToken,
  privateAddonForbiddenHeadResponse,
  privateAddonForbiddenResponse,
} from "@/lib/manifest-auth";
import { getBaseUrl } from "@/lib/origin";

export const runtime = "nodejs";

const MANIFEST_VARY = "Host, X-Forwarded-Host";

export async function OPTIONS() {
  return optionsResponse({ Vary: MANIFEST_VARY });
}

export async function HEAD(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenHeadResponse();
  }

  return headResponse({
    cacheControl: "no-store",
    headers: { Vary: MANIFEST_VARY },
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenResponse();
  }

  const baseOrigin = getBaseUrl(req).replace(/\/+$/, "");
  const scopedOrigin = `${baseOrigin}/u/${encodeURIComponent(token)}/archive`;

  const manifest = {
    id: "tech.mendut.bassnyamendutmendut.archive",
    name: "bassnyamendutmendut (Archive)",
    version: "5.5.0",
    description: "Zero-proxy Internet Archive Hi-Res & Lossless BitChord addon",
    origin: scopedOrigin,
    homepage: scopedOrigin,
    resources: ["search", "stream"],
    allowDownloads: 1,
    checkValidLossless: 0,
    bitchordAuth: false,
    settings: [
      {
        key: "quality",
        type: "select",
        label: "Audio quality",
        default: "best",
        options: [
          {
            value: "best",
            label: "Best Available (24-bit FLAC > FLAC > VBR MP3 > Ogg)",
          },
          {
            value: "mp3",
            label: "Compact MP3 (VBR MP3 > MP3 > Ogg)",
          },
        ],
      },
    ],
  };

  return jsonResponse(manifest, {
    status: 200,
    cacheControl: "no-store",
    headers: { Vary: MANIFEST_VARY },
  });
}
