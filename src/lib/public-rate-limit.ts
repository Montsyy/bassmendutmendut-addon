export type PublicRateLimitScope =
  | "public-search"
  | "public-stream"
  | "public-dash-segment"
  | "sync-init"
  | "sync";

export interface PublicRateLimitOptions {
  limit?: number;
  windowMs?: number;
  now?: number;
}

export interface PublicRateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const MAX_STORE_ENTRIES = 2_000;

const SCOPE_DEFAULTS: Record<
  PublicRateLimitScope,
  { limit: number; windowMs: number }
> = {
  "public-search": { limit: 30, windowMs: 60_000 },
  "public-stream": { limit: 45, windowMs: 60_000 },
  "public-dash-segment": { limit: 900, windowMs: 60_000 },
  "sync-init": { limit: 10, windowMs: 600_000 },
  sync: { limit: 120, windowMs: 60_000 },
};

const PUBLIC_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-BitChord-Token, X-BitChord-Proof",
};

const rateLimitStore = new Map<string, RateLimitEntry>();

function pruneStore(now: number): void {
  for (const [key, entry] of rateLimitStore.entries()) {
    if (entry.resetAt <= now) {
      rateLimitStore.delete(key);
    }
  }

  // Evict oldest keys if active entries still reach the cap to bound memory.
  while (rateLimitStore.size >= MAX_STORE_ENTRIES) {
    const oldestKey = rateLimitStore.keys().next().value;
    if (oldestKey === undefined) break;
    rateLimitStore.delete(oldestKey);
  }
}

export function extractClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded
      .split(",")
      .map((part) => part.trim())
      .find((part) => part.length > 0);
    if (first) {
      return first;
    }
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "127.0.0.1";
}

export function checkPublicRateLimit(
  ip: string,
  scope: PublicRateLimitScope,
  options?: PublicRateLimitOptions
): PublicRateLimitResult {
  const defaults = SCOPE_DEFAULTS[scope];
  const limit = Math.max(1, options?.limit ?? defaults.limit);
  const windowMs = Math.max(1_000, options?.windowMs ?? defaults.windowMs);
  const now = options?.now ?? Date.now();
  const normalizedIp = ip.trim() || "127.0.0.1";
  const key = `${scope}:${normalizedIp}`;

  const existing = rateLimitStore.get(key);
  if (existing && now < existing.resetAt) {
    if (existing.count >= limit) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: 0,
    };
  }

  if (existing) {
    rateLimitStore.delete(key);
  }

  if (rateLimitStore.size >= MAX_STORE_ENTRIES) {
    pruneStore(now);
  }

  rateLimitStore.set(key, {
    count: 1,
    resetAt: now + windowMs,
  });

  return {
    allowed: true,
    remaining: Math.max(0, limit - 1),
    retryAfterSeconds: 0,
  };
}

export function resetPublicRateLimitStore(): void {
  rateLimitStore.clear();
}

export function getPublicRateLimitStoreSize(): number {
  return rateLimitStore.size;
}

export function rateLimitExceededResponse(retryAfterSeconds: number): Response {
  const safeRetryAfter = Math.max(1, Math.ceil(retryAfterSeconds));

  return Response.json(
    {
      error: "rate_limited",
      code: "rate_limited",
      message: "Terlalu banyak permintaan. Silakan coba lagi sebentar.",
    },
    {
      status: 429,
      headers: {
        ...PUBLIC_CORS_HEADERS,
        "Cache-Control": "no-store",
        "Retry-After": String(safeRetryAfter),
      },
    }
  );
}
