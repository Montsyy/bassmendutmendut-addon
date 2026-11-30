import { optionsResponse } from "@/lib/http";
import {
  privateAddonForbiddenHeadResponse,
  privateAddonForbiddenResponse,
} from "@/lib/manifest-auth";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD() {
  return privateAddonForbiddenHeadResponse();
}

export async function GET() {
  return privateAddonForbiddenResponse();
}
