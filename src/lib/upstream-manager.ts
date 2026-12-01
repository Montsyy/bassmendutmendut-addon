export type UpstreamLastStatus = "healthy" | "unreachable" | "unknown";

export interface UpstreamAddon {
  id: string;
  label: string;
  baseUrl: string;
  enabled: boolean;
  supportsSearch: boolean;
  priority: number;
  version?: string;
  lastStatus?: UpstreamLastStatus;
  latencyMs?: number;
}

export interface DiscoveredUpstream {
  baseUrl: string;
  manifestUrl: string;
  label: string;
  status: "healthy" | "unreachable";
  latencyMs: number;
  version?: string;
}

export interface UpstreamResolutionResult<T> {
  data: T;
  upstreamId: string;
  upstreamLabel: string;
}

export interface UpstreamTestResult {
  id: string;
  label: string;
  status: "healthy" | "unreachable";
  latencyMs: number;
  version?: string;
  searchOk?: boolean;
  circuitOpen: boolean;
  checkedAt: string;
}

export interface PublicUpstreamSummary {
  total: number;
  enabled: number;
  healthy: number;
  unreachable: number;
  lastCheckedAt: string | null;
}

const DISCOVERY_TIMEOUT_MS = 3000;
const UPSTREAM_REQUEST_TIMEOUT_MS = 3000;
const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_COOLDOWN_MS = 60_000;
const UPSTREAM_SUMMARY_CACHE_TTL_MS = 60_000;

const KNOWN_SOURCE_LABELS: Record<string, string> = {
  tidal: "Tidal",
  qobuz: "Qobuz",
  deezer: "Deezer",
  music: "Music",
  apple: "Apple Music",
  spotify: "Spotify",
  amazon: "Amazon Music",
  youtube: "YouTube",
  ytmusic: "YT Music",
  soundcloud: "SoundCloud",
  flac: "FLAC",
  hifi: "HiFi",
  lossless: "Lossless",
  main: "Main",
  primary: "Primary",
  backup: "Backup",
  fallback: "Fallback",
};

const GENERIC_PATH_SEGMENTS = new Set([
  "a",
  "u",
  "k",
  "s",
  "api",
  "addon",
  "addons",
  "app",
  "auth",
  "key",
  "keys",
  "manifest",
  "public",
  "private",
  "stremio",
  "bitchord",
  "token",
  "tokens",
  "user",
  "users",
  "v1",
  "v2",
  "v3",
]);

interface CircuitBreakerEntry {
  consecutiveFailures: number;
  openUntil: number;
}

const globalForUpstreams = globalThis as unknown as {
  __mendutUpstreamBreaker?: Map<string, CircuitBreakerEntry>;
  __mendutUpstreamSummaryCache?: {
    data: PublicUpstreamSummary;
    expiresAt: number;
  } | null;
  __mendutUpstreamSummaryInFlight?: Promise<PublicUpstreamSummary> | null;
};

function getCircuitBreakerMap(): Map<string, CircuitBreakerEntry> {
  if (!globalForUpstreams.__mendutUpstreamBreaker) {
    globalForUpstreams.__mendutUpstreamBreaker = new Map();
  }
  return globalForUpstreams.__mendutUpstreamBreaker;
}

function isCircuitOpen(key: string): boolean {
  const entry = getCircuitBreakerMap().get(key);
  if (!entry) return false;
  if (entry.openUntil <= Date.now()) {
    if (entry.openUntil > 0) {
      entry.openUntil = 0;
      entry.consecutiveFailures = 0;
    }
    return false;
  }
  return true;
}

function recordUpstreamSuccess(key: string): void {
  getCircuitBreakerMap().delete(key);
}

function recordUpstreamFailure(key: string): void {
  const map = getCircuitBreakerMap();
  const prev = map.get(key) ?? { consecutiveFailures: 0, openUntil: 0 };
  const nextFailures = prev.consecutiveFailures + 1;
  map.set(key, {
    consecutiveFailures: nextFailures,
    openUntil:
      nextFailures >= CIRCUIT_BREAKER_THRESHOLD
        ? Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS
        : 0,
  });
}

/**
 * Safely joins an upstream baseUrl (root or sub-path) with a routePath
 * without ever producing double slashes in the path.
 */
export function buildUpstreamUrl(baseUrl: string, routePath: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const cleanRoute = routePath.trim().replace(/^\/+/, "");
  if (!cleanRoute) return cleanBase;
  return `${cleanBase}/${cleanRoute}`;
}

/**
 * Normalizes a single HTTP/HTTPS addon URL:
 * - Strips trailing punctuation from pasted text
 * - Strips query/hash when attached to /manifest.json
 * - Strips /manifest.json suffix (case-insensitive)
 * - Strips all trailing slashes while preserving path/token segments
 */
export function normalizeAddonUrl(rawUrl: string): string | null {
  const cleaned = rawUrl.trim().replace(/[.,;:!?)\]}"']+$/g, "");
  if (!cleaned) return null;

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  if (!parsed.hostname) {
    return null;
  }

  let pathname = parsed.pathname.replace(/\/+$/, "");
  if (/\/manifest\.json$/i.test(pathname)) {
    pathname = pathname.replace(/\/manifest\.json$/i, "").replace(/\/+$/, "");
  }

  return `${parsed.origin}${pathname}`;
}

/**
 * Extracts and normalizes all HTTP/HTTPS addon base URLs from arbitrary messy text
 * (numbered lists, bullets, commas, prose, multi-line), deduplicating in order.
 */
export function extractAndNormalizeAddonUrls(rawInput: string): string[] {
  if (!rawInput || typeof rawInput !== "string") {
    return [];
  }

  const matches = rawInput.match(/https?:\/\/[^\s<>"'`]+/gi);
  if (!matches) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const match of matches) {
    const normalized = normalizeAddonUrl(match);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }

  return result;
}

/**
 * Extracts a safe, human-readable non-token source segment from the URL path
 * (e.g. "tidal" -> "Tidal", "qobuz" -> "Qobuz", "music" -> "Music").
 * NEVER returns random tokens, hashes, UUIDs, or hostnames.
 */
export function extractSafePathLabel(baseUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return null;
  }

  const segments = parsed.pathname
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);

  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const seg = segments[i];
    const lower = seg.toLowerCase();
    if (KNOWN_SOURCE_LABELS[lower]) {
      return KNOWN_SOURCE_LABELS[lower];
    }
    if (
      /^[a-z]{3,16}$/i.test(seg) &&
      !GENERIC_PATH_SEGMENTS.has(lower)
    ) {
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    }
  }

  return null;
}

function sanitizeManifestName(rawName: unknown): string | null {
  if (typeof rawName !== "string") return null;
  const trimmed = rawName.trim().replace(/\s+/g, " ");
  if (!trimmed || trimmed.length > 60) return null;
  return trimmed;
}

function sanitizeManifestVersion(rawVersion: unknown): string | undefined {
  if (typeof rawVersion !== "string") return undefined;
  const trimmed = rawVersion.trim();
  if (!trimmed || trimmed.length > 32) return undefined;
  return trimmed;
}

interface ProbeOutcome {
  baseUrl: string;
  manifestUrl: string;
  manifestName: string | null;
  version?: string;
  status: "healthy" | "unreachable";
  latencyMs: number;
  safeSegment: string | null;
}

async function probeSingleUpstream(baseUrl: string): Promise<ProbeOutcome> {
  const manifestUrl = buildUpstreamUrl(baseUrl, "/manifest.json");
  const safeSegment = extractSafePathLabel(baseUrl);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT_MS);

  try {
    const res = await fetch(manifestUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);

    if (!res.ok) {
      return {
        baseUrl,
        manifestUrl,
        manifestName: null,
        status: "unreachable",
        latencyMs,
        safeSegment,
      };
    }

    const body: unknown = await res.json();
    if (!body || typeof body !== "object") {
      return {
        baseUrl,
        manifestUrl,
        manifestName: null,
        status: "unreachable",
        latencyMs,
        safeSegment,
      };
    }

    const record = body as Record<string, unknown>;
    return {
      baseUrl,
      manifestUrl,
      manifestName: sanitizeManifestName(record.name),
      version: sanitizeManifestVersion(record.version),
      status: "healthy",
      latencyMs,
      safeSegment,
    };
  } catch {
    return {
      baseUrl,
      manifestUrl,
      manifestName: null,
      status: "unreachable",
      latencyMs: Math.max(1, Date.now() - startedAt),
      safeSegment,
    };
  } finally {
    clearTimeout(timer);
  }
}

function assignSafeLabels(outcomes: ProbeOutcome[]): DiscoveredUpstream[] {
  const nameCounts = new Map<string, number>();
  for (const item of outcomes) {
    if (item.manifestName) {
      const key = item.manifestName.toLowerCase();
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }
  }

  const labelCounts = new Map<string, number>();
  const preliminaryLabels: string[] = [];
  let fallbackCounter = 0;

  for (const item of outcomes) {
    let baseLabel: string;
    if (item.manifestName) {
      const count = nameCounts.get(item.manifestName.toLowerCase()) ?? 1;
      if (count > 1 && item.safeSegment) {
        baseLabel = `${item.manifestName} (${item.safeSegment})`;
      } else {
        baseLabel = item.manifestName;
      }
    } else if (item.safeSegment) {
      baseLabel = item.safeSegment;
    } else {
      fallbackCounter += 1;
      baseLabel = `Fallback #${fallbackCounter}`;
    }

    preliminaryLabels.push(baseLabel);
    const key = baseLabel.toLowerCase();
    labelCounts.set(key, (labelCounts.get(key) ?? 0) + 1);
  }

  const seenLabelCounters = new Map<string, number>();

  return outcomes.map((item, idx) => {
    const rawLabel = preliminaryLabels[idx];
    const key = rawLabel.toLowerCase();
    const totalWithSame = labelCounts.get(key) ?? 1;

    let finalLabel = rawLabel;
    if (totalWithSame > 1) {
      const nextNum = (seenLabelCounters.get(key) ?? 0) + 1;
      seenLabelCounters.set(key, nextNum);
      finalLabel = `${rawLabel} #${nextNum}`;
    }

    const discovered: DiscoveredUpstream = {
      baseUrl: item.baseUrl,
      manifestUrl: item.manifestUrl,
      label: finalLabel,
      status: item.status,
      latencyMs: item.latencyMs,
      ...(item.version ? { version: item.version } : {}),
    };
    return discovered;
  });
}

/**
 * Extracts, normalizes, and probes addon URLs in parallel (3000ms timeout each)
 * and generates safe human-readable labels without ever exposing tokens/hashes.
 */
export async function discoverUpstreams(
  rawInput: string
): Promise<{ discovered: DiscoveredUpstream[]; totalExtracted: number }> {
  const urls = extractAndNormalizeAddonUrls(rawInput);
  if (urls.length === 0) {
    return { discovered: [], totalExtracted: 0 };
  }

  const settled = await Promise.allSettled(
    urls.map((url) => probeSingleUpstream(url))
  );

  const outcomes: ProbeOutcome[] = settled.map((entry, idx) => {
    if (entry.status === "fulfilled") {
      return entry.value;
    }
    const baseUrl = urls[idx];
    return {
      baseUrl,
      manifestUrl: buildUpstreamUrl(baseUrl, "/manifest.json"),
      manifestName: null,
      status: "unreachable",
      latencyMs: DISCOVERY_TIMEOUT_MS,
      safeSegment: extractSafePathLabel(baseUrl),
    };
  });

  return {
    discovered: assignSafeLabels(outcomes),
    totalExtracted: urls.length,
  };
}

/**
 * Coerces an untrusted object into a validated UpstreamAddon or returns null.
 */
export function coerceUpstreamAddon(
  raw: unknown,
  fallbackIndex = 0
): UpstreamAddon | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.baseUrl !== "string") return null;
  const baseUrl = normalizeAddonUrl(obj.baseUrl);
  if (!baseUrl) return null;

  const safeSegment = extractSafePathLabel(baseUrl);
  const rawLabel = typeof obj.label === "string" ? obj.label.trim() : "";
  const label =
    rawLabel.length > 0
      ? rawLabel.slice(0, 80)
      : safeSegment ?? `Fallback #${fallbackIndex + 1}`;

  const rawId = typeof obj.id === "string" ? obj.id.trim() : "";
  const id = rawId.length > 0 ? rawId.slice(0, 64) : `upstream-${fallbackIndex + 1}`;

  const enabled = typeof obj.enabled === "boolean" ? obj.enabled : true;
  const supportsSearch =
    typeof obj.supportsSearch === "boolean" ? obj.supportsSearch : false;

  const priority =
    typeof obj.priority === "number" && Number.isFinite(obj.priority)
      ? obj.priority
      : fallbackIndex + 1;

  const version = sanitizeManifestVersion(obj.version);
  const lastStatus: UpstreamLastStatus | undefined =
    obj.lastStatus === "healthy" ||
    obj.lastStatus === "unreachable" ||
    obj.lastStatus === "unknown"
      ? obj.lastStatus
      : undefined;
  const latencyMs =
    typeof obj.latencyMs === "number" &&
    Number.isFinite(obj.latencyMs) &&
    obj.latencyMs >= 0
      ? Math.round(obj.latencyMs)
      : undefined;

  return {
    id,
    label,
    baseUrl,
    enabled,
    supportsSearch,
    priority,
    ...(version ? { version } : {}),
    ...(lastStatus ? { lastStatus } : {}),
    ...(latencyMs !== undefined ? { latencyMs } : {}),
  };
}

/**
 * Validates an array of raw upstream entries.
 */
export function validateUpstreamAddons(raw: unknown[]): {
  upstreams: UpstreamAddon[];
  invalidIndices: number[];
} {
  const upstreams: UpstreamAddon[] = [];
  const invalidIndices: number[] = [];
  const seenUrls = new Set<string>();

  raw.forEach((item, idx) => {
    const coerced = coerceUpstreamAddon(item, idx);
    if (!coerced) {
      invalidIndices.push(idx);
      return;
    }
    if (seenUrls.has(coerced.baseUrl)) {
      return;
    }
    seenUrls.add(coerced.baseUrl);
    upstreams.push(coerced);
  });

  upstreams.sort((a, b) => a.priority - b.priority);
  return { upstreams, invalidIndices };
}

/**
 * Loads configured upstream fallback addons from process.env.UPSTREAM_ADDONS.
 */
export function loadUpstreamAddons(): UpstreamAddon[] {
  const raw = process.env.UPSTREAM_ADDONS?.trim();
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return validateUpstreamAddons(parsed).upstreams;
  } catch {
    return [];
  }
}

function isValidUpstreamPayload(
  kind: "stream" | "search",
  payload: unknown
): boolean {
  if (!payload || typeof payload !== "object") return false;
  const record = payload as Record<string, unknown>;

  if (kind === "stream") {
    if (typeof record.url === "string" && record.url.trim().length > 0) {
      return true;
    }
    if (Array.isArray(record.streams) && record.streams.length > 0) {
      return true;
    }
    return false;
  }

  return Array.isArray(record.tracks) && record.tracks.length > 0;
}

function hasLosslessMarkers(record: Record<string, unknown>): boolean {
  const codec = typeof record.codec === "string" ? record.codec.toLowerCase() : "";
  const container =
    typeof record.container === "string" ? record.container.toLowerCase() : "";
  const format =
    typeof record.format === "string" ? record.format.toLowerCase() : "";
  const mimeType =
    typeof record.mimeType === "string" ? record.mimeType.toLowerCase() : "";
  const quality =
    typeof record.quality === "string" ? record.quality.toLowerCase() : "";
  const description =
    typeof record.description === "string"
      ? record.description.toLowerCase()
      : "";

  if (
    codec.includes("flac") ||
    codec.includes("alac") ||
    container === "flac" ||
    format === "flac" ||
    mimeType.includes("flac")
  ) {
    return true;
  }

  return (
    quality.includes("flac") ||
    quality.includes("lossless") ||
    quality.includes("hi-res") ||
    quality.includes("24-bit") ||
    quality.includes("16-bit") ||
    description.includes("flac") ||
    description.includes("lossless") ||
    description.includes("hi-res")
  );
}

export function isLosslessStreamPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const record = payload as Record<string, unknown>;
  if (hasLosslessMarkers(record)) {
    return true;
  }
  if (Array.isArray(record.streams)) {
    return record.streams.some(
      (item) =>
        item &&
        typeof item === "object" &&
        hasLosslessMarkers(item as Record<string, unknown>)
    );
  }
  return false;
}

/**
 * Waterfall failover resolver with per-upstream 3s timeout and circuit breaker.
 * Intended to be called ONLY in catch/failure paths (or when `max` quality
 * downgraded to AAC on Tidal) so primary FLAC success incurs zero overhead.
 */
export async function resolveFromUpstreams<T = Record<string, unknown>>(options: {
  kind: "stream" | "search";
  routePath: string;
  preferLossless?: boolean;
}): Promise<UpstreamResolutionResult<T> | null> {
  const addons = loadUpstreamAddons().filter((addon) => {
    if (!addon.enabled) return false;
    if (options.kind === "search" && !addon.supportsSearch) return false;
    return true;
  });

  if (addons.length === 0) {
    return null;
  }

  for (const addon of addons) {
    if (isCircuitOpen(addon.baseUrl)) {
      continue;
    }

    const targetUrl = buildUpstreamUrl(addon.baseUrl, options.routePath);
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      UPSTREAM_REQUEST_TIMEOUT_MS
    );

    try {
      const res = await fetch(targetUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });

      if (!res.ok) {
        recordUpstreamFailure(addon.baseUrl);
        continue;
      }

      const data: unknown = await res.json();
      if (!isValidUpstreamPayload(options.kind, data)) {
        recordUpstreamFailure(addon.baseUrl);
        continue;
      }

      recordUpstreamSuccess(addon.baseUrl);

      // When `max` quality downgraded to AAC on Tidal, skip non-lossless upstreams
      // so we keep checking remaining addons for a genuine FLAC/Hi-Res stream.
      if (
        options.kind === "stream" &&
        options.preferLossless &&
        !isLosslessStreamPayload(data)
      ) {
        continue;
      }

      return {
        data: data as T,
        upstreamId: addon.id,
        upstreamLabel: addon.label,
      };
    } catch {
      recordUpstreamFailure(addon.baseUrl);
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

async function probeUpstreamSearch(baseUrl: string): Promise<boolean> {
  const searchUrl = buildUpstreamUrl(
    baseUrl,
    "/search?q=Daft+Punk+Get+Lucky&type=tracks&limit=1"
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT_MS);

  try {
    const res = await fetch(searchUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data: unknown = await res.json();
    if (!data || typeof data !== "object") return false;
    const record = data as Record<string, unknown>;
    return Array.isArray(record.tracks) || Array.isArray(record.items);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probes configured upstreams in parallel (3s timeout each), optionally testing
 * `/search` on `supportsSearch` upstreams, and updates circuit breaker state.
 */
export async function testConfiguredUpstreams(
  upstreams?: UpstreamAddon[],
  options?: { testSearch?: boolean }
): Promise<UpstreamTestResult[]> {
  const targets = upstreams ?? loadUpstreamAddons();
  if (targets.length === 0) return [];

  const testSearch = options?.testSearch === true;
  const checkedAt = new Date().toISOString();

  const settled = await Promise.allSettled(
    targets.map(async (addon): Promise<UpstreamTestResult> => {
      const probe = await probeSingleUpstream(addon.baseUrl);
      let searchOk: boolean | undefined;

      if (probe.status === "healthy") {
        if (testSearch && addon.supportsSearch) {
          searchOk = await probeUpstreamSearch(addon.baseUrl);
        }
        recordUpstreamSuccess(addon.baseUrl);
      } else {
        recordUpstreamFailure(addon.baseUrl);
      }

      return {
        id: addon.id,
        label: addon.label,
        status: probe.status,
        latencyMs: probe.latencyMs,
        ...(probe.version ? { version: probe.version } : {}),
        ...(searchOk !== undefined ? { searchOk } : {}),
        circuitOpen: isCircuitOpen(addon.baseUrl),
        checkedAt,
      };
    })
  );

  return settled.map((entry, idx) => {
    if (entry.status === "fulfilled") {
      return entry.value;
    }
    const addon = targets[idx];
    recordUpstreamFailure(addon.baseUrl);
    return {
      id: addon.id,
      label: addon.label,
      status: "unreachable",
      latencyMs: DISCOVERY_TIMEOUT_MS,
      circuitOpen: isCircuitOpen(addon.baseUrl),
      checkedAt,
    };
  });
}

/**
 * Returns a 60s-cached sanitized summary of configured upstreams with ZERO
 * URLs, hostnames, or tokens exposed.
 */
export async function getSanitizedUpstreamSummary(options?: {
  forceRefresh?: boolean;
}): Promise<PublicUpstreamSummary> {
  const forceRefresh = options?.forceRefresh === true;
  const now = Date.now();

  if (
    !forceRefresh &&
    globalForUpstreams.__mendutUpstreamSummaryCache &&
    globalForUpstreams.__mendutUpstreamSummaryCache.expiresAt > now
  ) {
    return globalForUpstreams.__mendutUpstreamSummaryCache.data;
  }

  if (!forceRefresh && globalForUpstreams.__mendutUpstreamSummaryInFlight) {
    return globalForUpstreams.__mendutUpstreamSummaryInFlight;
  }

  const runProbe = async (): Promise<PublicUpstreamSummary> => {
    const all = loadUpstreamAddons();
    const enabledList = all.filter((a) => a.enabled);
    if (all.length === 0) {
      return {
        total: 0,
        enabled: 0,
        healthy: 0,
        unreachable: 0,
        lastCheckedAt: null,
      };
    }

    if (enabledList.length === 0) {
      return {
        total: all.length,
        enabled: 0,
        healthy: 0,
        unreachable: 0,
        lastCheckedAt: new Date().toISOString(),
      };
    }

    const results = await testConfiguredUpstreams(enabledList, {
      testSearch: false,
    });
    const healthy = results.filter((r) => r.status === "healthy").length;
    const unreachable = results.length - healthy;

    return {
      total: all.length,
      enabled: enabledList.length,
      healthy,
      unreachable,
      lastCheckedAt: results[0]?.checkedAt ?? new Date().toISOString(),
    };
  };

  const promise = runProbe()
    .then((data) => {
      globalForUpstreams.__mendutUpstreamSummaryCache = {
        data,
        expiresAt: Date.now() + UPSTREAM_SUMMARY_CACHE_TTL_MS,
      };
      return data;
    })
    .finally(() => {
      globalForUpstreams.__mendutUpstreamSummaryInFlight = null;
    });

  globalForUpstreams.__mendutUpstreamSummaryInFlight = promise;
  return promise;
}
