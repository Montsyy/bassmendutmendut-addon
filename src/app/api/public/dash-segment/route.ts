import { NextRequest, NextResponse } from "next/server";
import { CORS_HEADERS, errorResponse, optionsResponse } from "@/lib/http";
import {
  checkPublicRateLimit,
  extractClientIp,
  rateLimitExceededResponse,
} from "@/lib/public-rate-limit";
import { isAllowedTidalCdnUrl } from "@/lib/tidal-cdn-allowlist";

export const runtime = "nodejs";

const SEGMENT_FETCH_TIMEOUT_MS = 8_000;

export async function OPTIONS() {
  return optionsResponse();
}

async function fetchSegmentWithSafeRedirect(
  targetUrl: URL,
  rangeHeader: string | null,
  signal: AbortSignal
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }

  const res = await fetch(targetUrl.toString(), {
    method: "GET",
    headers,
    redirect: "manual",
    cache: "no-store",
    signal,
  });

  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location");
    if (!location) {
      throw new Error("Upstream redirect missing Location header");
    }
    const redirectedUrl = isAllowedTidalCdnUrl(
      new URL(location, targetUrl).toString()
    );
    if (!redirectedUrl) {
      throw new Error("Blocked redirect to untrusted host");
    }
    return fetch(redirectedUrl.toString(), {
      method: "GET",
      headers,
      redirect: "manual",
      cache: "no-store",
      signal,
    });
  }

  return res;
}

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rateLimit = checkPublicRateLimit(clientIp, "public-dash-segment");
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit.retryAfterSeconds);
  }

  const rawUrl = req.nextUrl.searchParams.get("url") ?? "";
  const validatedUrl = isAllowedTidalCdnUrl(rawUrl);
  if (!validatedUrl) {
    return errorResponse(
      400,
      "invalid_segment_url",
      "Parameter url harus berupa tautan https://*.audio.tidal.com yang valid."
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEGMENT_FETCH_TIMEOUT_MS);

  try {
    const upstreamRes = await fetchSegmentWithSafeRedirect(
      validatedUrl,
      req.headers.get("range"),
      controller.signal
    );

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return errorResponse(
        upstreamRes.status >= 400 ? upstreamRes.status : 502,
        "upstream_segment_error",
        "Segmen audio upstream tidak tersedia."
      );
    }

    const responseHeaders = new Headers(CORS_HEADERS);
    responseHeaders.set(
      "Content-Type",
      upstreamRes.headers.get("content-type") || "audio/mp4"
    );
    responseHeaders.set("Cache-Control", "private, max-age=300");

    const passthroughHeaders = [
      "content-length",
      "content-range",
      "accept-ranges",
    ] as const;
    for (const name of passthroughHeaders) {
      const value = upstreamRes.headers.get(name);
      if (value) {
        responseHeaders.set(name, value);
      }
    }

    return new NextResponse(upstreamRes.body, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return errorResponse(
      isAbort ? 504 : 502,
      isAbort ? "segment_timeout" : "segment_fetch_failed",
      "Gagal memuat segmen audio DASH."
    );
  } finally {
    clearTimeout(timer);
  }
}
