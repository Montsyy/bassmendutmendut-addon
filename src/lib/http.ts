import { NextResponse } from "next/server";
import { TidalPoolError } from "@/lib/tidal-pool";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-BitChord-Token, X-BitChord-Proof",
};

export const CACHE_CONTROL = {
  catalog: "public, s-maxage=3600, stale-while-revalidate=86400",
  manifest: "public, s-maxage=300, stale-while-revalidate=3600",
  stream: "no-store",
  status: "no-store",
  publicStatus: "public, s-maxage=60, stale-while-revalidate=120",
} as const;

export function jsonResponse(
  data: unknown,
  options?: {
    status?: number;
    cacheControl?: string;
    headers?: Record<string, string>;
  }
): NextResponse {
  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    ...(options?.cacheControl ? { "Cache-Control": options.cacheControl } : {}),
    ...(options?.headers ?? {}),
  };

  return NextResponse.json(data, {
    status: options?.status ?? 200,
    headers,
  });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  extraHeaders?: Record<string, string>
): NextResponse {
  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    "Cache-Control": "no-store",
    ...(extraHeaders ?? {}),
  };

  return NextResponse.json(
    {
      error: code,
      code,
      message,
    },
    { status, headers }
  );
}

export function headResponse(options?: {
  status?: number;
  contentType?: string;
  cacheControl?: string;
  headers?: Record<string, string>;
}): NextResponse {
  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    "Content-Type": options?.contentType ?? "application/json; charset=utf-8",
    ...(options?.cacheControl ? { "Cache-Control": options.cacheControl } : {}),
    ...(options?.headers ?? {}),
  };

  return new NextResponse(null, {
    status: options?.status ?? 200,
    headers,
  });
}

export function optionsResponse(extraHeaders?: Record<string, string>): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...CORS_HEADERS,
      ...(extraHeaders ?? {}),
    },
  });
}

interface HttpStatusError {
  status: number;
  code: string;
  message: string;
}

function isHttpStatusError(err: unknown): err is HttpStatusError {
  if (!(err instanceof Error)) return false;
  const record = err as unknown as Record<string, unknown>;
  return (
    typeof record.status === "number" &&
    Number.isInteger(record.status) &&
    record.status >= 400 &&
    record.status < 600 &&
    typeof record.code === "string"
  );
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof TidalPoolError) {
    const headers: Record<string, string> = {};
    if (err.status === 429 && err.retryAfterSeconds) {
      headers["Retry-After"] = String(err.retryAfterSeconds);
    }
    return errorResponse(err.status, err.code, err.message, headers);
  }

  if (isHttpStatusError(err)) {
    return errorResponse(err.status, err.code, err.message);
  }

  const message =
    err instanceof Error ? err.message : "Unexpected server error";
  return errorResponse(500, "internal_error", message);
}
