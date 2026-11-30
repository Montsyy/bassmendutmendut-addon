import { createHash } from "node:crypto";

export interface TidalAccountConfig {
  id: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  countryCode: string;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number; // epoch ms
}

interface AccountRuntimeState {
  healthy: boolean;
  consecutiveFailures: number;
  cooldownUntil: number;
  lastErrorStatus?: number;
  lastErrorReason?: string;
}

export interface PoolAccountStatus {
  id: string;
  countryCode: string;
  healthy: boolean;
  inCooldown: boolean;
}

export interface PoolStatusSummary {
  configuredCount: number;
  healthyCount: number;
  inCooldownCount: number;
  cacheBackend: "memory" | "upstash";
  accounts: PoolAccountStatus[];
}

export class TidalPoolError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    status = 503,
    code = "TIDAL_POOL_ERROR",
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "TidalPoolError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

interface TidalPoolGlobals {
  tokenCache: Map<string, CachedToken>;
  inFlightRefresh: Map<string, Promise<CachedToken>>;
  accountStates: Map<string, AccountRuntimeState>;
  roundRobinIndex: number;
}

const globalForPool = globalThis as unknown as {
  __mendutTidalPool?: TidalPoolGlobals;
};

function getPoolGlobals(): TidalPoolGlobals {
  if (!globalForPool.__mendutTidalPool) {
    globalForPool.__mendutTidalPool = {
      tokenCache: new Map<string, CachedToken>(),
      inFlightRefresh: new Map<string, Promise<CachedToken>>(),
      accountStates: new Map<string, AccountRuntimeState>(),
      roundRobinIndex: 0,
    };
  }
  return globalForPool.__mendutTidalPool;
}

const TOKEN_EXPIRY_BUFFER_MS = 120_000;
const ACCOUNT_ATTEMPT_TIMEOUT_MS = 3_500;
const REDIS_TIMEOUT_MS = 1_200;
const TIDAL_OAUTH_TOKEN_URL = "https://auth.tidal.com/v1/oauth2/token";

function getRedisConfig(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim();
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim();

  if (url && token) {
    return { url: url.replace(/\/+$/, ""), token };
  }
  return null;
}

function accountFingerprint(account: TidalAccountConfig): string {
  return createHash("sha256")
    .update(`${account.id}:${account.clientId}:${account.refreshToken}`)
    .digest("hex")
    .slice(0, 24);
}

export function normalizeCountryCode(value: unknown): string {
  if (typeof value === "string") {
    const trimmed = value.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return "US";
}

export function coerceTidalAccount(
  raw: unknown,
  fallbackId: string
): TidalAccountConfig | null {
  return coerceAccount(raw, fallbackId);
}

function coerceAccount(
  raw: unknown,
  fallbackId: string
): TidalAccountConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;

  const clientId =
    typeof record.clientId === "string"
      ? record.clientId.trim()
      : typeof record.client_id === "string"
        ? record.client_id.trim()
        : "";
  const clientSecret =
    typeof record.clientSecret === "string"
      ? record.clientSecret.trim()
      : typeof record.client_secret === "string"
        ? record.client_secret.trim()
        : "";
  const refreshToken =
    typeof record.refreshToken === "string"
      ? record.refreshToken.trim()
      : typeof record.refresh_token === "string"
        ? record.refresh_token.trim()
        : "";

  if (!clientId || !clientSecret || !refreshToken) {
    return null;
  }

  const id =
    typeof record.id === "string" && record.id.trim().length > 0
      ? record.id.trim()
      : fallbackId;

  const countryCode = normalizeCountryCode(
    record.countryCode ?? record.country_code
  );

  return {
    id,
    clientId,
    clientSecret,
    refreshToken,
    countryCode,
  };
}

function parseIndexedAccountString(
  raw: string,
  indexLabel: string
): TidalAccountConfig | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return coerceAccount(parsed, `account-${indexLabel}`);
    } catch {
      return null;
    }
  }

  const parts = trimmed.split("|").map((p) => p.trim());
  if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
    return {
      id: `account-${indexLabel}`,
      clientId: parts[0],
      clientSecret: parts[1],
      refreshToken: parts[2],
      countryCode: normalizeCountryCode(parts[3]),
    };
  }

  return null;
}

/**
 * Loads and validates Tidal accounts from TIDAL_ACCOUNTS and TIDAL_ACCOUNT_N env vars.
 * Never throws on missing or malformed environment values.
 */
export function loadTidalAccounts(
  env: NodeJS.ProcessEnv = process.env
): TidalAccountConfig[] {
  const accounts: TidalAccountConfig[] = [];
  const seenFingerprints = new Set<string>();

  const pushAccount = (account: TidalAccountConfig | null) => {
    if (!account) return;
    const fp = `${account.clientId}:${account.refreshToken}`;
    if (seenFingerprints.has(fp)) return;
    seenFingerprints.add(fp);
    accounts.push(account);
  };

  const accountsJson = env.TIDAL_ACCOUNTS?.trim();
  if (accountsJson) {
    try {
      const parsed: unknown = JSON.parse(accountsJson);
      if (Array.isArray(parsed)) {
        parsed.forEach((item, idx) => {
          pushAccount(coerceAccount(item, `account-${idx + 1}`));
        });
      } else if (parsed && typeof parsed === "object") {
        pushAccount(coerceAccount(parsed, "account-1"));
      }
    } catch {
      // Malformed TIDAL_ACCOUNTS JSON is ignored safely
    }
  }

  const indexedIndices = new Set<number>();
  for (const key of Object.keys(env)) {
    const match = /^TIDAL_ACCOUNT_(\d+)$/.exec(key);
    if (match) {
      indexedIndices.add(Number.parseInt(match[1], 10));
    }
    const splitMatch = /^TIDAL_(?:CLIENT_ID|ACCOUNT_(\d+)_CLIENT_ID)(?:_(\d+))?$/.exec(
      key
    );
    if (splitMatch) {
      const num = splitMatch[1] ?? splitMatch[2];
      if (num) indexedIndices.add(Number.parseInt(num, 10));
    }
  }

  const sortedIndices = Array.from(indexedIndices).sort((a, b) => a - b);
  for (const idx of sortedIndices) {
    const rawVal = env[`TIDAL_ACCOUNT_${idx}`];
    if (rawVal) {
      pushAccount(parseIndexedAccountString(rawVal, String(idx)));
      continue;
    }

    const clientId =
      env[`TIDAL_ACCOUNT_${idx}_CLIENT_ID`]?.trim() ??
      env[`TIDAL_CLIENT_ID_${idx}`]?.trim() ??
      "";
    const clientSecret =
      env[`TIDAL_ACCOUNT_${idx}_CLIENT_SECRET`]?.trim() ??
      env[`TIDAL_CLIENT_SECRET_${idx}`]?.trim() ??
      "";
    const refreshToken =
      env[`TIDAL_ACCOUNT_${idx}_REFRESH_TOKEN`]?.trim() ??
      env[`TIDAL_REFRESH_TOKEN_${idx}`]?.trim() ??
      "";
    const countryCode =
      env[`TIDAL_ACCOUNT_${idx}_COUNTRY_CODE`]?.trim() ??
      env[`TIDAL_COUNTRY_CODE_${idx}`]?.trim();

    if (clientId && clientSecret && refreshToken) {
      pushAccount({
        id: `account-${idx}`,
        clientId,
        clientSecret,
        refreshToken,
        countryCode: normalizeCountryCode(countryCode),
      });
    }
  }

  return accounts;
}

async function readRedisToken(cacheKey: string): Promise<CachedToken | null> {
  const redis = getRedisConfig();
  if (!redis) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${redis.url}/get/${encodeURIComponent(`mendut:tidal:tok:${cacheKey}`)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${redis.token}` },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string | null };
    if (!data.result) return null;
    const parsed = JSON.parse(data.result) as Partial<CachedToken>;
    if (
      typeof parsed.accessToken === "string" &&
      typeof parsed.expiresAt === "number" &&
      parsed.expiresAt - TOKEN_EXPIRY_BUFFER_MS > Date.now()
    ) {
      return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function writeRedisToken(
  cacheKey: string,
  token: CachedToken
): Promise<void> {
  const redis = getRedisConfig();
  if (!redis) return;

  const ttlSeconds = Math.max(
    30,
    Math.floor((token.expiresAt - Date.now()) / 1000)
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    await fetch(
      `${redis.url}/set/${encodeURIComponent(`mendut:tidal:tok:${cacheKey}`)}?EX=${ttlSeconds}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redis.token}`,
          "Content-Type": "text/plain",
        },
        body: JSON.stringify(token),
        signal: controller.signal,
      }
    );
  } catch {
    // Ignore Redis write errors; memory cache remains intact
  } finally {
    clearTimeout(timer);
  }
}

async function deleteRedisToken(cacheKey: string): Promise<void> {
  const redis = getRedisConfig();
  if (!redis) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    await fetch(
      `${redis.url}/del/${encodeURIComponent(`mendut:tidal:tok:${cacheKey}`)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${redis.token}` },
        signal: controller.signal,
      }
    );
  } catch {
    // Ignore
  } finally {
    clearTimeout(timer);
  }
}

export type OAuthProbeResult =
  | {
      ok: true;
      accessToken: string;
      latencyMs: number;
    }
  | {
      ok: false;
      kind: "expired" | "rate_limited" | "timeout" | "error";
      httpStatus: number | null;
      retryAfterSeconds?: number;
      detail: string;
      latencyMs: number;
    };

type RawOAuthFetchResult =
  | {
      ok: true;
      token: CachedToken;
    }
  | {
      ok: false;
      httpStatus: number;
      errorCode?: string;
      retryAfterSeconds?: number;
      detail: string;
    };

async function fetchOAuthTokenRaw(
  account: TidalAccountConfig,
  signal: AbortSignal
): Promise<RawOAuthFetchResult> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: account.refreshToken,
    client_id: account.clientId,
    client_secret: account.clientSecret,
  });

  const res = await fetch(TIDAL_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    signal,
    cache: "no-store",
  });

  if (!res.ok) {
    const retryAfterSeconds =
      res.status === 429
        ? parseRetryAfter(res.headers.get("retry-after"))
        : undefined;
    const rawText = await res.text().catch(() => "");
    let errorCode: string | undefined;
    let detail = `OAuth token refresh failed (${res.status})`;

    if (rawText) {
      try {
        const parsed = JSON.parse(rawText) as {
          error?: string;
          error_description?: string;
          userMessage?: string;
          message?: string;
        };
        if (typeof parsed.error === "string" && parsed.error.trim()) {
          errorCode = parsed.error.trim();
        }
        const desc =
          parsed.error_description || parsed.userMessage || parsed.message;
        if (typeof desc === "string" && desc.trim()) {
          detail = `${errorCode ? `${errorCode}: ` : ""}${desc.trim()}`;
        } else if (errorCode) {
          detail = `OAuth error: ${errorCode} (${res.status})`;
        }
      } catch {
        // Ignore non-JSON error body
      }
    }

    return {
      ok: false,
      httpStatus: res.status,
      errorCode,
      retryAfterSeconds,
      detail,
    };
  }

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    return {
      ok: false,
      httpStatus: 502,
      errorCode: "missing_access_token",
      detail: "OAuth response missing access_token",
    };
  }

  const expiresInMs =
    typeof data.expires_in === "number" && data.expires_in > 0
      ? data.expires_in * 1000
      : 86_400_000;

  return {
    ok: true,
    token: {
      accessToken: data.access_token,
      expiresAt: Date.now() + expiresInMs,
    },
  };
}

async function refreshOAuthToken(
  account: TidalAccountConfig,
  signal: AbortSignal
): Promise<CachedToken> {
  const result = await fetchOAuthTokenRaw(account, signal);
  if (!result.ok) {
    if (result.errorCode === "missing_access_token") {
      throw new TidalPoolError(
        "OAuth response missing access_token",
        502,
        "tidal_auth"
      );
    }
    throw new TidalPoolError(
      `OAuth token refresh failed (${result.httpStatus})`,
      result.httpStatus === 401 || result.httpStatus === 403
        ? 502
        : result.httpStatus,
      "tidal_auth"
    );
  }
  return result.token;
}

/**
 * Probes an account's OAuth refresh token directly against TIDAL_OAUTH_TOKEN_URL
 * with an AbortController timeout, updating or invalidating the shared token cache.
 */
export async function probeAccountOAuthToken(
  account: TidalAccountConfig,
  timeoutMs = 4000,
  externalSignal?: AbortSignal
): Promise<OAuthProbeResult> {
  const startMs = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const signal = externalSignal
    ? AbortSignal.any([externalSignal, controller.signal])
    : controller.signal;

  try {
    const result = await fetchOAuthTokenRaw(account, signal);
    const latencyMs = Math.max(0, Date.now() - startMs);

    if (result.ok) {
      const globals = getPoolGlobals();
      const fp = accountFingerprint(account);
      globals.tokenCache.set(fp, result.token);
      await writeRedisToken(fp, result.token);
      return {
        ok: true,
        accessToken: result.token.accessToken,
        latencyMs,
      };
    }

    if (result.httpStatus === 429) {
      return {
        ok: false,
        kind: "rate_limited",
        httpStatus: 429,
        retryAfterSeconds: result.retryAfterSeconds,
        detail: result.retryAfterSeconds
          ? `${result.detail} (Retry-After: ${result.retryAfterSeconds}s)`
          : result.detail,
        latencyMs,
      };
    }

    const lowerDetail = result.detail.toLowerCase();
    const lowerError = (result.errorCode ?? "").toLowerCase();
    const isClientError =
      lowerError === "invalid_client" ||
      lowerError === "unauthorized_client" ||
      lowerDetail.includes("invalid_client") ||
      lowerDetail.includes("client with token") ||
      lowerDetail.includes("client id");
    const isExpired =
      !isClientError &&
      (result.httpStatus === 401 ||
        (result.httpStatus === 400 &&
          (lowerError === "invalid_grant" ||
            lowerError === "expired_token" ||
            lowerDetail.includes("invalid_grant") ||
            lowerDetail.includes("expired") ||
            lowerDetail.includes("revoked") ||
            !result.errorCode)));

    if (isExpired) {
      await invalidateAccountToken(account);
      return {
        ok: false,
        kind: "expired",
        httpStatus: result.httpStatus,
        detail: result.detail,
        latencyMs,
      };
    }

    return {
      ok: false,
      kind: "error",
      httpStatus: result.httpStatus,
      detail: result.detail,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Math.max(0, Date.now() - startMs);
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError");

    if (isAbort) {
      return {
        ok: false,
        kind: "timeout",
        httpStatus: null,
        detail: `OAuth token request timed out after ${timeoutMs}ms`,
        latencyMs,
      };
    }

    return {
      ok: false,
      kind: "error",
      httpStatus: null,
      detail: err instanceof Error ? err.message : "OAuth network error",
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getAccessTokenForAccount(
  account: TidalAccountConfig,
  signal: AbortSignal
): Promise<string> {
  const globals = getPoolGlobals();
  const fp = accountFingerprint(account);

  const memCached = globals.tokenCache.get(fp);
  if (memCached && memCached.expiresAt - TOKEN_EXPIRY_BUFFER_MS > Date.now()) {
    return memCached.accessToken;
  }

  const redisCached = await readRedisToken(fp);
  if (redisCached) {
    globals.tokenCache.set(fp, redisCached);
    return redisCached.accessToken;
  }

  let pending = globals.inFlightRefresh.get(fp);
  if (!pending) {
    pending = (async () => {
      const fresh = await refreshOAuthToken(account, signal);
      globals.tokenCache.set(fp, fresh);
      await writeRedisToken(fp, fresh);
      return fresh;
    })().finally(() => {
      globals.inFlightRefresh.delete(fp);
    });
    globals.inFlightRefresh.set(fp, pending);
  }

  const resolved = await pending;
  return resolved.accessToken;
}

export async function invalidateAccountToken(
  account: TidalAccountConfig
): Promise<void> {
  const globals = getPoolGlobals();
  const fp = accountFingerprint(account);
  globals.tokenCache.delete(fp);
  await deleteRedisToken(fp);
}

function getOrCreateState(accountId: string): AccountRuntimeState {
  const globals = getPoolGlobals();
  let state = globals.accountStates.get(accountId);
  if (!state) {
    state = {
      healthy: true,
      consecutiveFailures: 0,
      cooldownUntil: 0,
    };
    globals.accountStates.set(accountId, state);
  }
  return state;
}

function markAccountSuccess(accountId: string): void {
  const state = getOrCreateState(accountId);
  state.healthy = true;
  state.consecutiveFailures = 0;
  state.cooldownUntil = 0;
  state.lastErrorStatus = undefined;
  state.lastErrorReason = undefined;
}

function markAccountFailure(
  accountId: string,
  status: number,
  reason: string,
  retryAfterSeconds?: number
): void {
  const state = getOrCreateState(accountId);
  state.consecutiveFailures += 1;
  state.lastErrorStatus = status;
  state.lastErrorReason = reason;

  let cooldownMs = 30_000;
  if (status === 429) {
    cooldownMs = (retryAfterSeconds ?? 60) * 1000;
  } else if (status === 401 || status === 403) {
    cooldownMs = 180_000;
  }
  state.cooldownUntil = Date.now() + cooldownMs;
  if (state.consecutiveFailures >= 2 || status === 401 || status === 403) {
    state.healthy = false;
  }
}

interface ParsedTidalErrorBody {
  subStatus?: number;
  message?: string;
}

function parseTidalErrorBody(bodyText: string): ParsedTidalErrorBody {
  if (!bodyText) return {};
  try {
    const parsed = JSON.parse(bodyText) as {
      subStatus?: number;
      userMessage?: string;
      message?: string;
      error?: string;
    };
    return {
      subStatus: typeof parsed.subStatus === "number" ? parsed.subStatus : undefined,
      message: parsed.userMessage || parsed.message || parsed.error,
    };
  } catch {
    return {};
  }
}

function isTrackRegionUnavailable(
  status: number,
  subStatus: number | undefined,
  bodyText: string
): boolean {
  if (subStatus === 4005 || subStatus === 4034) {
    return true;
  }
  if (status === 451) return true;
  const lower = bodyText.toLowerCase();
  return (
    lower.includes("not available in your country") ||
    lower.includes("asset is not ready") ||
    lower.includes("geo") ||
    lower.includes("territory")
  );
}

export function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const numeric = Number.parseInt(headerValue.trim(), 10);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(300, Math.max(5, numeric));
  }
  return undefined;
}

function selectOrderedAccounts(
  accounts: TidalAccountConfig[],
  preferCountry?: string
): TidalAccountConfig[] {
  if (accounts.length === 0) return [];
  const globals = getPoolGlobals();
  const start = globals.roundRobinIndex % accounts.length;
  globals.roundRobinIndex = (start + 1) % accounts.length;

  const rotated = [...accounts.slice(start), ...accounts.slice(0, start)];
  const targetCountry =
    preferCountry && preferCountry.trim()
      ? normalizeCountryCode(preferCountry)
      : undefined;

  const now = Date.now();
  const preferredHealthy: TidalAccountConfig[] = [];
  const otherHealthy: TidalAccountConfig[] = [];
  const preferredReady: TidalAccountConfig[] = [];
  const otherReady: TidalAccountConfig[] = [];
  const preferredCooledDown: TidalAccountConfig[] = [];
  const otherCooledDown: TidalAccountConfig[] = [];

  for (const acc of rotated) {
    const state = getOrCreateState(acc.id);
    const isPreferred = targetCountry !== undefined && acc.countryCode === targetCountry;
    const isReady = state.cooldownUntil <= now;
    const isHealthy = state.healthy && isReady;

    if (isHealthy) {
      (isPreferred ? preferredHealthy : otherHealthy).push(acc);
    } else if (isReady) {
      (isPreferred ? preferredReady : otherReady).push(acc);
    } else {
      (isPreferred ? preferredCooledDown : otherCooledDown).push(acc);
    }
  }

  return [
    ...preferredHealthy,
    ...otherHealthy,
    ...preferredReady,
    ...otherReady,
    ...preferredCooledDown,
    ...otherCooledDown,
  ];
}

export interface TidalFailoverOptions {
  preferCountry?: string;
  signal?: AbortSignal;
}

export interface TidalRequestContext {
  account: TidalAccountConfig;
  accessToken: string;
  signal: AbortSignal;
}

/**
 * Executes an upstream Tidal API operation using round-robin account rotation,
 * strict 3500ms AbortController timeout per account attempt, and automatic failover
 * on 429, 401, 403, geo-block, 5xx, or timeout errors.
 */
export async function withTidalFailover<T>(
  operation: (ctx: TidalRequestContext) => Promise<Response>,
  parseSuccess: (res: Response, account: TidalAccountConfig) => Promise<T>,
  options?: TidalFailoverOptions
): Promise<T> {
  if (options?.signal?.aborted) {
    throw new TidalPoolError("Tidal request aborted", 504, "upstream_timeout");
  }

  const accounts = loadTidalAccounts();
  if (accounts.length === 0) {
    throw new TidalPoolError(
      "No Tidal accounts configured. Set TIDAL_ACCOUNTS or TIDAL_ACCOUNT_1.",
      503,
      "unavailable"
    );
  }

  const ordered = selectOrderedAccounts(accounts, options?.preferCountry);
  let lastError: TidalPoolError | null = null;

  for (const account of ordered) {
    if (options?.signal?.aborted) {
      throw new TidalPoolError("Tidal request aborted", 504, "upstream_timeout");
    }

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      ACCOUNT_ATTEMPT_TIMEOUT_MS
    );
    const signal = options?.signal
      ? AbortSignal.any([options.signal, controller.signal])
      : controller.signal;

    try {
      const accessToken = await getAccessTokenForAccount(account, signal);

      const response = await operation({
        account,
        accessToken,
        signal,
      });

      if (response.ok) {
        markAccountSuccess(account.id);
        return await parseSuccess(response, account);
      }

      const bodyText = await response.text().catch(() => "");
      const parsedBody = parseTidalErrorBody(bodyText);
      const trackUnavailable = isTrackRegionUnavailable(
        response.status,
        parsedBody.subStatus,
        bodyText
      );

      // 4005/4034 indicates track-level unavailability, not invalid credentials.
      if (response.status === 401 && !trackUnavailable) {
        await invalidateAccountToken(account);
      }

      if (trackUnavailable) {
        lastError = new TidalPoolError(
          parsedBody.message || "Track unavailable in account region",
          404,
          "not_found"
        );
        continue;
      }

      if (response.status === 429) {
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        markAccountFailure(account.id, 429, "rate_limited", retryAfter);
        lastError = new TidalPoolError(
          "Upstream Tidal rate limit reached",
          429,
          "rate_limited",
          retryAfter ?? 60
        );
        continue;
      }

      if (
        response.status === 401 ||
        response.status === 403 ||
        response.status >= 500
      ) {
        markAccountFailure(
          account.id,
          response.status,
          `http_${response.status}`
        );
        lastError = new TidalPoolError(
          parsedBody.message || `Tidal upstream error (${response.status})`,
          response.status === 401 || response.status === 403 ? 502 : 503,
          "tidal_unavailable"
        );
        continue;
      }

      // Clean 404 / 400 non-retryable upstream response
      throw new TidalPoolError(
        parsedBody.message || `Tidal resource not found (${response.status})`,
        response.status === 404 ? 404 : 400,
        response.status === 404 ? "not_found" : "invalid_request"
      );
    } catch (err) {
      if (options?.signal?.aborted) {
        throw new TidalPoolError("Tidal request aborted", 504, "upstream_timeout");
      }

      if (
        err instanceof TidalPoolError &&
        (err.code === "not_found" || err.code === "invalid_request")
      ) {
        throw err;
      }

      const isAbort =
        err instanceof Error &&
        (err.name === "AbortError" || err.name === "TimeoutError");

      if (err instanceof TidalPoolError) {
        markAccountFailure(account.id, err.status, err.code, err.retryAfterSeconds);
        lastError = err;
        continue;
      }

      const status = isAbort ? 504 : 502;
      const code = isAbort ? "upstream_timeout" : "tidal_unavailable";
      markAccountFailure(account.id, status, code);
      lastError = new TidalPoolError(
        isAbort
          ? `Tidal request timed out after ${ACCOUNT_ATTEMPT_TIMEOUT_MS}ms`
          : err instanceof Error
            ? err.message
            : "Tidal network error",
        status,
        code
      );
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  throw (
    lastError ??
    new TidalPoolError(
      "All configured Tidal accounts failed.",
      503,
      "tidal_unavailable"
    )
  );
}

/**
 * Returns a safe, non-secret summary of the Tidal account pool for status endpoints and UI.
 */
export function getPoolStatus(): PoolStatusSummary {
  const accounts = loadTidalAccounts();
  const now = Date.now();

  const statuses: PoolAccountStatus[] = accounts.map((acc) => {
    const state = getOrCreateState(acc.id);
    const inCooldown = state.cooldownUntil > now;
    const healthy = state.healthy && !inCooldown;
    return {
      id: acc.id,
      countryCode: acc.countryCode,
      healthy,
      inCooldown,
    };
  });

  return {
    configuredCount: statuses.length,
    healthyCount: statuses.filter((s) => s.healthy).length,
    inCooldownCount: statuses.filter((s) => s.inCooldown).length,
    cacheBackend: getRedisConfig() ? "upstash" : "memory",
    accounts: statuses,
  };
}

/**
 * Returns the current round-robin cursor index for pipeline inspection.
 */
export function getRoundRobinPointer(): number {
  return getPoolGlobals().roundRobinIndex;
}

export type AccountProbeStatus =
  | "healthy"
  | "rate_limited"
  | "expired"
  | "error"
  | "timeout";

export interface AccountProbeResult {
  index: number;
  id: string;
  countryCode: string;
  status: AccountProbeStatus;
  httpStatus: number | null;
  retryAfterSeconds?: number;
  latencyMs: number;
  tier: string | null;
  detail: string;
}

export interface ProbeSummary {
  total: number;
  healthy: number;
  rateLimited: number;
  expired: number;
  error: number;
  checkedAt: string;
}

const DEFAULT_PROBE_TIMEOUT_MS = 4000;
const PROBE_TRACK_ID = "251380837";

function normalizeProbeTier(
  tags: string[],
  audioQuality?: string
): string | null {
  const upperTags = tags.map((t) => t.toUpperCase());
  if (
    upperTags.includes("HIRES_LOSSLESS") ||
    upperTags.includes("HI_RES_LOSSLESS")
  ) {
    return "HI_RES_LOSSLESS";
  }
  if (upperTags.includes("DOLBY_ATMOS")) {
    return "DOLBY_ATMOS";
  }
  if (upperTags.includes("LOSSLESS")) {
    return "LOSSLESS";
  }
  if (typeof audioQuality === "string" && audioQuality.trim()) {
    return audioQuality.trim().toUpperCase();
  }
  return tags[0]?.trim() || null;
}

export function buildProbeSummary(results: AccountProbeResult[]): ProbeSummary {
  let healthy = 0;
  let rateLimited = 0;
  let expired = 0;
  let error = 0;

  for (const r of results) {
    if (r.status === "healthy") healthy += 1;
    else if (r.status === "rate_limited") rateLimited += 1;
    else if (r.status === "expired") expired += 1;
    else error += 1; // counts both "error" and "timeout"
  }

  return {
    total: results.length,
    healthy,
    rateLimited,
    expired,
    error,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Probes a single Tidal account (OAuth refresh + track metadata check) under a
 * strict AbortController timeout budget. Shared by admin and public health routes.
 */
export async function probeAccountHealth(
  account: TidalAccountConfig,
  index: number,
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS
): Promise<AccountProbeResult> {
  const startMs = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const oauth = await probeAccountOAuthToken(
      account,
      timeoutMs,
      controller.signal
    );

    if (!oauth.ok) {
      return {
        index,
        id: account.id,
        countryCode: account.countryCode,
        status: oauth.kind,
        httpStatus: oauth.httpStatus,
        retryAfterSeconds: oauth.retryAfterSeconds,
        latencyMs: oauth.latencyMs,
        tier: null,
        detail: oauth.detail,
      };
    }

    const url = `https://api.tidal.com/v1/tracks/${PROBE_TRACK_ID}?countryCode=${encodeURIComponent(
      account.countryCode
    )}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${oauth.accessToken}`,
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    const latencyMs = Math.max(0, Date.now() - startMs);

    if (res.ok) {
      let detail = "OK";
      let tier: string | null = null;
      try {
        const data = (await res.json()) as {
          audioQuality?: string;
          mediaMetadata?: { tags?: string[] };
        };
        const tags = Array.isArray(data.mediaMetadata?.tags)
          ? data.mediaMetadata.tags.filter((t) => typeof t === "string")
          : [];
        tier = normalizeProbeTier(tags, data.audioQuality);
        const rawTierLabel =
          tags.length > 0
            ? tags.join(", ")
            : typeof data.audioQuality === "string" && data.audioQuality
              ? data.audioQuality
              : "";
        if (rawTierLabel) {
          detail = `OK (${rawTierLabel})`;
        }
      } catch {
        // Ignore JSON parse errors on 200 OK
      }

      return {
        index,
        id: account.id,
        countryCode: account.countryCode,
        status: "healthy",
        httpStatus: res.status,
        latencyMs,
        tier,
        detail,
      };
    }

    const bodyText = await res.text().catch(() => "");
    let apiDetail = `Tidal API HTTP ${res.status}`;
    if (bodyText) {
      try {
        const parsed = JSON.parse(bodyText) as {
          userMessage?: string;
          message?: string;
          subStatus?: number;
        };
        const msg = parsed.userMessage || parsed.message;
        if (typeof msg === "string" && msg.trim()) {
          apiDetail = parsed.subStatus
            ? `${msg.trim()} (subStatus ${parsed.subStatus})`
            : msg.trim();
        }
      } catch {
        // Ignore non-JSON error body
      }
    }

    if (res.status === 429) {
      const retryAfter = parseRetryAfter(res.headers.get("retry-after"));
      return {
        index,
        id: account.id,
        countryCode: account.countryCode,
        status: "rate_limited",
        httpStatus: 429,
        retryAfterSeconds: retryAfter,
        latencyMs,
        tier: null,
        detail: retryAfter
          ? `${apiDetail} (Retry-After: ${retryAfter}s)`
          : apiDetail,
      };
    }

    if (res.status === 401) {
      await invalidateAccountToken(account);
      return {
        index,
        id: account.id,
        countryCode: account.countryCode,
        status: "expired",
        httpStatus: 401,
        latencyMs,
        tier: null,
        detail: apiDetail,
      };
    }

    return {
      index,
      id: account.id,
      countryCode: account.countryCode,
      status: "error",
      httpStatus: res.status,
      latencyMs,
      tier: null,
      detail: apiDetail,
    };
  } catch (err) {
    const latencyMs = Math.max(0, Date.now() - startMs);
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError");

    return {
      index,
      id: account.id,
      countryCode: account.countryCode,
      status: isAbort ? "timeout" : "error",
      httpStatus: null,
      latencyMs,
      tier: null,
      detail: isAbort
        ? `Tidal API probe timed out after ${timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : "Tidal API probe failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probes all provided Tidal accounts in parallel via Promise.allSettled.
 */
export async function probeAccountsPool(
  accounts: TidalAccountConfig[],
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS
): Promise<{ summary: ProbeSummary; results: AccountProbeResult[] }> {
  if (accounts.length === 0) {
    return {
      summary: buildProbeSummary([]),
      results: [],
    };
  }

  const settled = await Promise.allSettled(
    accounts.map((account, index) =>
      probeAccountHealth(account, index, timeoutMs)
    )
  );

  const results: AccountProbeResult[] = settled.map((item, index) => {
    if (item.status === "fulfilled") {
      return item.value;
    }
    const acc = accounts[index];
    return {
      index,
      id: acc.id,
      countryCode: acc.countryCode,
      status: "error",
      httpStatus: null,
      latencyMs: 0,
      tier: null,
      detail:
        item.reason instanceof Error
          ? item.reason.message
          : "Unexpected probe failure",
    };
  });

  return {
    summary: buildProbeSummary(results),
    results,
  };
}
