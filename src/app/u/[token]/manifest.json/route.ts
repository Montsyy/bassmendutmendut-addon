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
  const scopedOrigin = `${baseOrigin}/u/${encodeURIComponent(token)}`;

  const manifest = {
    id: "tech.mendut.bassnyamendutmendut",
    name: "bassnyamendutmendut",
    version: "5.5.0",
    description:
      "Zero-proxy unified Tidal, NetEase Non-VIP & Internet Archive BitChord addon",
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
        default: "max",
        options: [
          {
            value: "max",
            label: "Hi-Res Lossless & Lossless (24-bit / 192 kHz FLAC)",
          },
          {
            value: "lossless",
            label: "CD Lossless Only (16-bit / 44.1 kHz FLAC)",
          },
          {
            value: "high",
            label: "High Fidelity (320 kbps AAC)",
          },
          {
            value: "low",
            label: "Data Saver (96 kbps AAC)",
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
