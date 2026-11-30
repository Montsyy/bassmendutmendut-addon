import { NextRequest } from "next/server";
import {
  CACHE_CONTROL,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { getBaseUrl } from "@/lib/origin";

export const runtime = "nodejs";

const MANIFEST_VARY = "Host, X-Forwarded-Host";

export async function OPTIONS() {
  return optionsResponse({ Vary: MANIFEST_VARY });
}

export async function HEAD() {
  return headResponse({
    cacheControl: CACHE_CONTROL.manifest,
    headers: { Vary: MANIFEST_VARY },
  });
}

export async function GET(req: NextRequest) {
  const origin = getBaseUrl(req);

  const manifest = {
    id: "tech.mendut.bassnyamendutmendut",
    name: "bassnyamendutmendut",
    version: "2.2.1",
    description: "Zero-proxy Tidal Hi-Res & Lossless BitChord addon",
    origin,
    homepage: origin,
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
            label: "Hi-Res & Dolby Atmos (24-bit / 192 kHz FLAC)",
          },
          {
            value: "lossless",
            label: "CD Lossless (16-bit / 44.1 kHz FLAC)",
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
    cacheControl: CACHE_CONTROL.manifest,
    headers: { Vary: MANIFEST_VARY },
  });
}
