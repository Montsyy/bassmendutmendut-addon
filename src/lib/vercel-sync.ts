import {
  coerceTidalAccount,
  loadTidalAccounts,
  type TidalAccountConfig,
} from "@/lib/tidal-pool";
import {
  loadUpstreamAddons,
  validateUpstreamAddons,
  type UpstreamAddon,
} from "@/lib/upstream-manager";

const VERCEL_API_BASE = "https://api.vercel.com";
const VERCEL_TIMEOUT_MS = 10_000;

export interface VercelSyncResult {
  ok: boolean;
  envUpdated: boolean;
  redeployTriggered: boolean;
  deploymentId: string | null;
  accountCount: number;
  message: string;
}

export interface VercelSyncUnavailable {
  ok: false;
  code: "vercel_unconfigured";
  message: string;
  missing: string[];
}

function readVercelConfig(): {
  vercelToken: string;
  projectId: string;
  teamId: string;
  teamQuery: string;
} | null {
  const vercelToken = process.env.VERCEL_TOKEN?.trim();
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (!vercelToken || !projectId) return null;
  const teamId = process.env.VERCEL_TEAM_ID?.trim() ?? "";
  const teamQuery = teamId
    ? `&teamId=${encodeURIComponent(teamId)}`
    : "";
  return { vercelToken, projectId, teamId, teamQuery };
}

async function fetchVercelEnvArrayByKey(
  envKey: string,
  signal?: AbortSignal
): Promise<unknown[] | null> {
  const config = readVercelConfig();
  if (!config) return null;

  const { vercelToken, projectId, teamQuery } = config;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VERCEL_TIMEOUT_MS);
  const mergedSignal = signal
    ? AbortSignal.any([signal, controller.signal])
    : controller.signal;

  try {
    const queryPrefix = teamQuery ? `?decrypt=true${teamQuery}` : "?decrypt=true";
    const url = `${VERCEL_API_BASE}/v9/projects/${encodeURIComponent(
      projectId
    )}/env${queryPrefix}`;

    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${vercelToken}`,
      },
      signal: mergedSignal,
      cache: "no-store",
    });

    if (!res.ok) return null;

    const data = (await res.json()) as {
      envs?: Array<{
        key?: string;
        value?: string;
        target?: string[];
      }>;
    };

    const envs = Array.isArray(data.envs) ? data.envs : [];
    const matching = envs.filter(
      (item) => item.key === envKey && typeof item.value === "string"
    );
    if (matching.length === 0) return null;

    const prodEnv =
      matching.find(
        (item) =>
          Array.isArray(item.target) && item.target.includes("production")
      ) ?? matching[0];

    const parsed: unknown = JSON.parse(prodEnv.value ?? "[]");
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches the latest TIDAL_ACCOUNTS directly from Vercel's env API (decrypted)
 * so that concurrent or recent updates aren't overwritten by stale process.env.
 * Falls back to loadTidalAccounts() when Vercel credentials are unavailable or fail.
 */
export async function fetchLatestAccountsFromVercel(
  signal?: AbortSignal
): Promise<TidalAccountConfig[]> {
  const parsed = await fetchVercelEnvArrayByKey("TIDAL_ACCOUNTS", signal);
  if (!parsed) {
    return loadTidalAccounts();
  }

  const accounts: TidalAccountConfig[] = [];
  const seen = new Set<string>();
  parsed.forEach((item, idx) => {
    const coerced = coerceTidalAccount(item, `account-${idx + 1}`);
    if (!coerced) return;
    const fp = `${coerced.clientId}:${coerced.refreshToken}`;
    if (seen.has(fp)) return;
    seen.add(fp);
    accounts.push(coerced);
  });
  return accounts;
}

/**
 * Fetches the latest UPSTREAM_ADDONS from Vercel's env API (decrypted),
 * falling back to loadUpstreamAddons() from process.env when unavailable.
 */
export async function fetchLatestUpstreamsFromVercel(
  signal?: AbortSignal
): Promise<{ upstreams: UpstreamAddon[]; source: "vercel" | "env" }> {
  const parsed = await fetchVercelEnvArrayByKey("UPSTREAM_ADDONS", signal);
  if (!parsed) {
    return {
      upstreams: loadUpstreamAddons(),
      source: "env",
    };
  }

  return {
    upstreams: validateUpstreamAddons(parsed).upstreams,
    source: "vercel",
  };
}

/**
 * Merges a new account into the existing pool, replacing any existing entry
 * with the same account id or clientId:refreshToken fingerprint.
 */
export function mergeAccountIntoPool(
  newAccount: TidalAccountConfig,
  existingAccounts?: TidalAccountConfig[]
): TidalAccountConfig[] {
  const existing = existingAccounts ?? loadTidalAccounts();
  const fp = `${newAccount.clientId}:${newAccount.refreshToken}`;
  const seen = new Set<string>();
  const merged: TidalAccountConfig[] = [];

  for (const acc of existing) {
    if (acc.id === newAccount.id) continue;
    const accFp = `${acc.clientId}:${acc.refreshToken}`;
    if (accFp === fp) continue;
    if (seen.has(accFp)) continue;
    seen.add(accFp);
    merged.push(acc);
  }

  seen.add(fp);
  merged.push(newAccount);
  return merged;
}

/**
 * Removes accounts matching any id in removeIds from the pool.
 */
export function removeAccountsFromPool(
  removeIds: string[],
  existingAccounts?: TidalAccountConfig[]
): TidalAccountConfig[] {
  const existing = existingAccounts ?? loadTidalAccounts();
  const removeSet = new Set(
    removeIds.map((id) => id.trim()).filter((id) => id.length > 0)
  );
  if (removeSet.size === 0) return existing;
  return existing.filter((acc) => !removeSet.has(acc.id));
}

async function upsertVercelEnvAndRedeploy(
  envKey: string,
  envValue: string,
  itemCount: number,
  signal?: AbortSignal
): Promise<VercelSyncResult | null> {
  const config = readVercelConfig();
  if (!config) return null;

  const { vercelToken, projectId, teamQuery } = config;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VERCEL_TIMEOUT_MS);

  const mergedSignal = signal
    ? AbortSignal.any([signal, controller.signal])
    : controller.signal;

  try {
    const upsertUrl = `${VERCEL_API_BASE}/v10/projects/${encodeURIComponent(
      projectId
    )}/env?upsert=true${teamQuery}`;

    const upsertRes = await fetch(upsertUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${vercelToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        key: envKey,
        value: envValue,
        type: "encrypted",
        target: ["production", "preview"],
      }),
      signal: mergedSignal,
      cache: "no-store",
    });

    if (!upsertRes.ok) {
      const errText = await upsertRes.text().catch(() => "");
      let detail = `Vercel env upsert failed (${upsertRes.status})`;
      if (errText) {
        try {
          const parsed = JSON.parse(errText) as {
            error?: { message?: string };
          };
          if (parsed.error?.message) {
            detail = parsed.error.message;
          }
        } catch {
          // non-JSON error body
        }
      }
      return {
        ok: false,
        envUpdated: false,
        redeployTriggered: false,
        deploymentId: null,
        accountCount: itemCount,
        message: detail,
      };
    }

    let redeployTriggered = false;
    let deploymentId: string | null = null;
    let redeployDetail = "Environment variable updated.";

    const listUrl = `${VERCEL_API_BASE}/v6/deployments?projectId=${encodeURIComponent(
      projectId
    )}&limit=1${teamQuery}`;

    const listRes = await fetch(listUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${vercelToken}` },
      signal: mergedSignal,
      cache: "no-store",
    });

    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        deployments?: Array<{ uid?: string; name?: string }>;
      };
      const latest = listData.deployments?.[0];
      if (latest?.uid && latest?.name) {
        const deployUrl = `${VERCEL_API_BASE}/v13/deployments${
          config.teamId
            ? `?teamId=${encodeURIComponent(config.teamId)}`
            : ""
        }`;
        const deployRes = await fetch(deployUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${vercelToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: latest.name,
            deploymentId: latest.uid,
            target: "production",
          }),
          signal: mergedSignal,
          cache: "no-store",
        });

        if (deployRes.ok) {
          const deployData = (await deployRes.json()) as {
            id?: string;
            uid?: string;
          };
          redeployTriggered = true;
          deploymentId = deployData.id ?? deployData.uid ?? null;
          redeployDetail = `${envKey} synced and redeploy triggered.`;
        } else {
          redeployDetail = `${envKey} synced, but redeploy failed (${deployRes.status}).`;
        }
      } else {
        redeployDetail = `${envKey} synced, but no existing deployment was found to redeploy.`;
      }
    } else {
      redeployDetail = `${envKey} synced, but listing deployments failed (${listRes.status}).`;
    }

    return {
      ok: true,
      envUpdated: true,
      redeployTriggered,
      deploymentId,
      accountCount: itemCount,
      message: redeployDetail,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Upserts TIDAL_ACCOUNTS env var on Vercel and triggers a production redeploy.
 * Returns null if Vercel credentials are not configured.
 */
export async function syncAccountsToVercel(
  accounts: TidalAccountConfig[],
  signal?: AbortSignal
): Promise<VercelSyncResult | null> {
  return upsertVercelEnvAndRedeploy(
    "TIDAL_ACCOUNTS",
    JSON.stringify(accounts),
    accounts.length,
    signal
  );
}

/**
 * Upserts UPSTREAM_ADDONS env var (encrypted) on Vercel and triggers a production redeploy.
 * Returns null if Vercel credentials are not configured.
 */
export async function syncUpstreamsToVercel(
  upstreams: UpstreamAddon[],
  signal?: AbortSignal
): Promise<VercelSyncResult | null> {
  return upsertVercelEnvAndRedeploy(
    "UPSTREAM_ADDONS",
    JSON.stringify(upstreams),
    upstreams.length,
    signal
  );
}

/**
 * Validates an array of raw account objects and returns validated TidalAccountConfig[].
 * Returns null if any account is invalid.
 */
export function validateAccounts(
  raw: unknown[]
): { accounts: TidalAccountConfig[]; invalidIndices: number[] } {
  const accounts: TidalAccountConfig[] = [];
  const invalidIndices: number[] = [];

  raw.forEach((item, idx) => {
    const coerced = coerceTidalAccount(item, `account-${idx + 1}`);
    if (
      !coerced ||
      coerced.clientSecret === "[REDACTED]" ||
      coerced.refreshToken === "[REDACTED]"
    ) {
      invalidIndices.push(idx);
    } else {
      accounts.push(coerced);
    }
  });

  return { accounts, invalidIndices };
}

export function sanitizeAccountForPreview(acc: TidalAccountConfig) {
  return {
    id: acc.id,
    clientId: acc.clientId,
    clientSecret: "[REDACTED]",
    refreshToken: "[REDACTED]",
    countryCode: acc.countryCode,
  };
}

export function getMissingVercelConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.VERCEL_TOKEN?.trim()) missing.push("VERCEL_TOKEN");
  if (!process.env.VERCEL_PROJECT_ID?.trim()) missing.push("VERCEL_PROJECT_ID");
  return missing;
}
