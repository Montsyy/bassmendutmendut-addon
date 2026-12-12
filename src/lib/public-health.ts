import {
  probeArchiveHealth,
  type ArchiveHealthProbe,
} from "@/lib/providers/archive";
import {
  probeNetEaseHealth,
  type NetEaseHealthProbe,
} from "@/lib/providers/netease";
import {
  getRoundRobinPointer,
  loadTidalAccounts,
  probeAccountsPool,
  type AccountProbeResult,
  type AccountProbeStatus,
} from "@/lib/tidal-pool";

export type PublicSystemStatus = "operational" | "degraded" | "offline";

export interface PublicAccountHealth {
  slot: string;
  countryCode: string;
  status: AccountProbeStatus;
  latencyMs: number;
  tier: string | null;
  detail: string;
}

export interface PublicDedicatedRoutesHealth {
  netease: NetEaseHealthProbe;
  archive: ArchiveHealthProbe;
}

export interface PublicStatusResponse {
  version: "5.9.0";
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
  dedicatedRoutes: PublicDedicatedRoutesHealth;
}

export const PUBLIC_PROBE_TIMEOUT_MS = 4000;
export const DEDICATED_ROUTE_PROBE_TIMEOUT_MS = 3000;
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
  dedicatedRoutes: PublicDedicatedRoutesHealth
): PublicStatusResponse {
  return {
    version: "5.9.0",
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
    dedicatedRoutes,
  };
}

async function runSanitizedPoolProbe(): Promise<PublicStatusResponse> {
  const configured = loadTidalAccounts();

  const [poolProbe, neteaseHealth, archiveHealth] = await Promise.all([
    configured.length > 0
      ? probeAccountsPool(configured, PUBLIC_PROBE_TIMEOUT_MS)
      : Promise.resolve(null),
    probeNetEaseHealth({ timeoutMs: DEDICATED_ROUTE_PROBE_TIMEOUT_MS }),
    probeArchiveHealth({ timeoutMs: DEDICATED_ROUTE_PROBE_TIMEOUT_MS }),
  ]);

  const dedicatedRoutes: PublicDedicatedRoutesHealth = {
    netease: neteaseHealth,
    archive: archiveHealth,
  };

  if (!poolProbe) {
    return buildEmptyPublicStatus(dedicatedRoutes);
  }

  const { summary, results } = poolProbe;
  const accounts = results.map((res, idx) => sanitizeAccountHealth(res, idx));
  const healthySlots = accounts
    .filter((a) => a.status === "healthy")
    .map((a) => a.slot);
  const bypassedSlots = accounts
    .filter((a) => a.status !== "healthy")
    .map((a) => a.slot);

  return {
    version: "5.9.0",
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
    dedicatedRoutes,
  };
}

/**
 * Returns sanitized public Tidal account pool health, dedicated NetEase/Archive
 * route probes, and pipeline metadata, protected by a 60-second in-memory cache
 * and in-flight probe deduplication.
 */
export async function getPublicPoolHealth(): Promise<PublicStatusResponse> {
  const globals = getPublicHealthGlobals();
  const now = Date.now();

  if (globals.cached && globals.cached.expiresAt > now) {
    return globals.cached.data;
  }

  if (!globals.inFlight) {
    globals.inFlight = runSanitizedPoolProbe()
      .then((data) => {
        globals.cached = {
          data,
          expiresAt: Date.now() + PUBLIC_HEALTH_CACHE_TTL_MS,
        };
        return data;
      })
      .finally(() => {
        globals.inFlight = null;
      });
  }

  return globals.inFlight;
}
