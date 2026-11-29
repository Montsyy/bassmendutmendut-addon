import type { NextRequest } from "next/server";

type RequestLike = Request | NextRequest | { headers: Headers };

function firstHeaderValue(headers: Headers, name: string): string | null {
  const raw = headers.get(name);
  if (!raw) return null;
  const first = raw
    .split(",")
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  return first ?? null;
}

function isLocalHost(host: string): boolean {
  const lower = host.toLowerCase();
  return (
    lower.startsWith("localhost") ||
    lower.startsWith("127.0.0.1") ||
    lower.startsWith("[::1]")
  );
}

/**
 * Resolves the public origin URL dynamically at runtime from proxy headers,
 * the request Host header, VERCEL_URL, or localhost fallback.
 */
export function getBaseUrl(req?: RequestLike): string {
  const headers = req?.headers;

  if (headers) {
    const forwardedHost = firstHeaderValue(headers, "x-forwarded-host");
    const hostHeader = firstHeaderValue(headers, "host");
    const rawHost = forwardedHost ?? hostHeader;

    if (rawHost) {
      const cleanHost = rawHost.replace(/\/+$/, "");
      const forwardedProto = firstHeaderValue(headers, "x-forwarded-proto")?.toLowerCase();
      const proto =
        forwardedProto === "http" || forwardedProto === "https"
          ? forwardedProto
          : isLocalHost(cleanHost)
            ? "http"
            : "https";

      return `${proto}://${cleanHost}`;
    }

    if (req instanceof Request && req.url) {
      try {
        const parsed = new URL(req.url);
        if (parsed.origin && parsed.origin !== "null") {
          return parsed.origin;
        }
      } catch {
        // Fall through to VERCEL_URL / localhost fallback
      }
    }
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    const stripped = vercelUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (stripped) {
      return `https://${stripped}`;
    }
  }

  return "http://localhost:3000";
}
