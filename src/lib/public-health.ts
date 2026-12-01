import {
  getRoundRobinPointer,
  loadTidalAccounts,
  probeAccountsPool,
  type AccountProbeResult,
  type AccountProbeStatus,
} from "@/lib/tidal-pool";
import {
  getSanitizedUpstreamSummary,
  type PublicUpstreamSummary,
} from "@/lib/upstream-manager";
import { APP_VERSION } from "@/lib/version";

export type PublicSystemStatus = "operational" | "degraded" | "offline";

export interface PublicAccountHealth {
  slot: string;
  countryCode: string;
  status: AccountProbeStatus;
  latencyMs: number;
  tier: string | null;
  detail: string;
}

export interface PublicStatusResponse {
  version: string;
  system: {
    status: PublicSystemStatus;
    region: "sin1";
    mode: "zero-proxy";
    failoverEnabled: true;
    checkedAt: string;
  };
  summary: {
    totalAccounts: number;
    healthyCount: number;
    rateLimitedCount: number;
    expiredCount: number;
    errorCount: number;
    avgLatencyMs: number;
  };
  pipeline: {
    strategy: "round-robin-failover";
    timeoutMs: 4000;
    activeSlotIndex: number | null;
    healthySlots: string[];
    bypassedSlots: string[];
    activeSlotsCount: number;
    bypassedSlotsCount: number;
  };
  accounts: PublicAccountHealth[];
  upstreams?: PublicUpstreamSummary;
}

export const PUBLIC_PROBE_TIMEOUT_MS = 4000;
export const PUBLIC_HEALTH_CACHE_TTL_MS = 60_000;

interface PublicHealthGlobals {
  cached: {
    data: PublicStatusResponse;
    expiresAt: number;
  } | null;
  inFlight: Promise<PublicStatusResponse> | null;
}

const globalForPublicHealth = globalThis as unknown as {
  __mendutPublicHealth?: PublicHealthGlobals;
};

function getPublicHealthGlobals(): PublicHealthGlobals {
  if (!globalForPublicHealth.__mendutPublicHealth) {
    globalForPublicHealth.__mendutPublicHealth = {
      cached: null,
      inFlight: null,
    };
  }
  return globalForPublicHealth.__mendutPublicHealth;
}

function sanitizePublicDetail(result: AccountProbeResult): string {
  switch (result.status) {
    case "healthy":
      return result.tier ? `OK (${result.tier})` : "OK";
    case "rate_limited":
      return result.retryAfterSeconds
        ? `Rate Limit 429 (Retry-After: ${result.retryAfterSeconds}s)`
        : "Rate Limit 429";
    case "expired":
      return "Token expired or revoked";
    case "timeout":
      return `Probe timed out (>${PUBLIC_PROBE_TIMEOUT_MS}ms)`;
    case "error":
    default:
      return result.httpStatus
        ? `Upstream error (HTTP ${result.httpStatus})`
        : "Upstream connection error";
  }
}

function sanitizeAccountHealth(
  result: AccountProbeResult,
  index: number
): PublicAccountHealth {
  return {
    slot: `Pool #${index + 1}`,
    countryCode: result.countryCode,
    status: result.status,
    latencyMs: result.latencyMs,
    tier: result.status === "healthy" ? result.tier : null,
    detail: sanitizePublicDetail(result),
  };
}

function resolveActiveSlotIndex(accounts: PublicAccountHealth[]): number | null {
  if (accounts.length === 0) return null;
  const start = getRoundRobinPointer() % accounts.length;
  for (let offset = 0; offset < accounts.length; offset += 1) {
    const idx = (start + offset) % accounts.length;
    if (accounts[idx]?.status === "healthy") {
      return idx;
    }
  }
  return null;
}

function computeAvgLatencyMs(accounts: PublicAccountHealth[]): number {
  if (accounts.length === 0) return 0;
  const healthy = accounts.filter((a) => a.status === "healthy");
  const sample = healthy.length > 0 ? healthy : accounts;
  const sum = sample.reduce((acc, item) => acc + item.latencyMs, 0);
  return Math.round(sum / sample.length);
}

function resolveSystemStatus(
  totalAccounts: number,
  healthyCount: number
): PublicSystemStatus {
  if (totalAccounts === 0 || healthyCount === 0) {
    return "offline";
  }
  if (healthyCount < totalAccounts) {
    return "degraded";
  }
  return "operational";
}

function buildEmptyPublicStatus(
  upstreams?: PublicUpstreamSummary
): PublicStatusResponse {
  return {
    version: APP_VERSION,
    system: {
      status: "offline",
      region: "sin1",
      mode: "zero-proxy",
      failoverEnabled: true,
      checkedAt: new Date().toISOString(),
    },
    summary: {
      totalAccounts: 0,
      healthyCount: 0,
      rateLimitedCount: 0,
      expiredCount: 0,
      errorCount: 0,
      avgLatencyMs: 0,
    },
    pipeline: {
      strategy: "round-robin-failover",
      timeoutMs: PUBLIC_PROBE_TIMEOUT_MS,
      activeSlotIndex: null,
      healthySlots: [],
      bypassedSlots: [],
      activeSlotsCount: 0,
      bypassedSlotsCount: 0,
    },
    accounts: [],
    ...(upstreams ? { upstreams } : {}),
  };
}

async function runSanitizedPoolProbe(options?: {
  forceRefresh?: boolean;
}): Promise<PublicStatusResponse> {
  const configured = loadTidalAccounts();
  const upstreamsPromise = getSanitizedUpstreamSummary({
    forceRefresh: options?.forceRefresh,
  });

  if (configured.length === 0) {
    const upstreams = await upstreamsPromise;
    return buildEmptyPublicStatus(upstreams);
  }

  const [{ summary, results }, upstreams] = await Promise.all([
    probeAccountsPool(configured, PUBLIC_PROBE_TIMEOUT_MS),
    upstreamsPromise,
  ]);

  const accounts = results.map((res, idx) => sanitizeAccountHealth(res, idx));
  const healthySlots = accounts
    .filter((a) => a.status === "healthy")
    .map((a) => a.slot);
  const bypassedSlots = accounts
    .filter((a) => a.status !== "healthy")
    .map((a) => a.slot);

  return {
    version: APP_VERSION,
    system: {
      status: resolveSystemStatus(summary.total, summary.healthy),
      region: "sin1",
      mode: "zero-proxy",
      failoverEnabled: true,
      checkedAt: summary.checkedAt,
    },
    summary: {
      totalAccounts: summary.total,
      healthyCount: summary.healthy,
      rateLimitedCount: summary.rateLimited,
      expiredCount: summary.expired,
      errorCount: summary.error,
      avgLatencyMs: computeAvgLatencyMs(accounts),
    },
    pipeline: {
      strategy: "round-robin-failover",
      timeoutMs: PUBLIC_PROBE_TIMEOUT_MS,
      activeSlotIndex: resolveActiveSlotIndex(accounts),
      healthySlots,
      bypassedSlots,
      activeSlotsCount: healthySlots.length,
      bypassedSlotsCount: bypassedSlots.length,
    },
    accounts,
    upstreams,
  };
}

/**
 * Returns sanitized public Tidal account pool health and pipeline metadata,
 * protected by a 60-second in-memory cache and in-flight probe deduplication.
 */
export async function getPublicPoolHealth(options?: {
  forceRefresh?: boolean;
}): Promise<PublicStatusResponse> {
  const globals = getPublicHealthGlobals();
  const forceRefresh = options?.forceRefresh === true;
  const now = Date.now();

  if (!forceRefresh && globals.cached && globals.cached.expiresAt > now) {
    return globals.cached.data;
  }

  if (forceRefresh || !globals.inFlight) {
    const promise = runSanitizedPoolProbe({ forceRefresh })
      .then((data) => {
        globals.cached = {
          data,
          expiresAt: Date.now() + PUBLIC_HEALTH_CACHE_TTL_MS,
        };
        return data;
      })
      .finally(() => {
        if (globals.inFlight === promise) {
          globals.inFlight = null;
        }
      });

    globals.inFlight = promise;
    return promise;
  }

  return globals.inFlight;
}
