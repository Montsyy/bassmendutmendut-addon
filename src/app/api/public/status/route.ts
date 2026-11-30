import {
  CACHE_CONTROL,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import { getPublicPoolHealth } from "@/lib/public-health";

export const runtime = "nodejs";

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD() {
  return headResponse({
    cacheControl: CACHE_CONTROL.publicStatus,
  });
}

export async function GET() {
  const statusPayload = await getPublicPoolHealth();

  return jsonResponse(statusPayload, {
    status: 200,
    cacheControl: CACHE_CONTROL.publicStatus,
  });
}
