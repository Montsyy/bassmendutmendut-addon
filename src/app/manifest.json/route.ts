import { optionsResponse } from "@/lib/http";
import {
  privateAddonForbiddenHeadResponse,
  privateAddonForbiddenResponse,
} from "@/lib/manifest-auth";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse({ Vary: "Host, X-Forwarded-Host" });
}

export async function HEAD() {
  return privateAddonForbiddenHeadResponse();
}

export async function GET() {
  return privateAddonForbiddenResponse();
}
