import { Redis } from "@upstash/redis";
import type { SyncCasResult, SyncKvClient } from "./sync-service";

export type SyncKvSource = "vercel-kv" | "upstash";

export interface SyncKvConfig {
  url: string;
  token: string;
  source: SyncKvSource;
}

type EnvLike = Record<string, string | undefined>;

const COMPARE_AND_SWAP_PREFIX_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then
  return -1
end
if string.sub(current, 1, string.len(ARGV[1])) ~= ARGV[1] then
  return 0
end
redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3]))
return 1
`;

export function resolveSyncKvConfig(env: EnvLike = process.env): SyncKvConfig | null {
  const kvUrl = env.KV_REST_API_URL?.trim();
  const kvToken = env.KV_REST_API_TOKEN?.trim();
  if (kvUrl && kvToken) {
    return { url: kvUrl, token: kvToken, source: "vercel-kv" };
  }

  const upstashUrl = env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    return { url: upstashUrl, token: upstashToken, source: "upstash" };
  }

  return null;
}

export function createUpstashSyncKvClient(config: SyncKvConfig): SyncKvClient {
  const redis = new Redis({
    url: config.url,
    token: config.token,
    automaticDeserialization: false,
    enableTelemetry: false,
  });

  return {
    async get(key) {
      const value = await redis.get<string>(key);
      return typeof value === "string" ? value : null;
    },
    async setWithTtl(key, value, ttlSeconds, options) {
      const result = options?.onlyIfAbsent
        ? await redis.set(key, value, { ex: ttlSeconds, nx: true })
        : await redis.set(key, value, { ex: ttlSeconds });
      return result === "OK";
    },
    async expire(key, ttlSeconds) {
      return Number(await redis.expire(key, ttlSeconds)) === 1;
    },
    async del(keys) {
      if (keys.length === 0) return 0;
      return Number(await redis.del(...keys));
    },
    async compareAndSwapPrefix(key, expectedPrefix, value, ttlSeconds): Promise<SyncCasResult> {
      const result = Number(
        await redis.eval<[string, string, number], number>(
          COMPARE_AND_SWAP_PREFIX_SCRIPT,
          [key],
          [expectedPrefix, value, ttlSeconds]
        )
      );
      if (result === 1) return "ok";
      if (result === -1) return "missing";
      return "conflict";
    },
  };
}

let cachedClient: { fingerprint: string; client: SyncKvClient } | null = null;

export function getSyncKvClient(): SyncKvClient | null {
  const config = resolveSyncKvConfig();
  if (!config) return null;

  const fingerprint = `${config.url}\n${config.token}`;
  if (cachedClient?.fingerprint !== fingerprint) {
    cachedClient = { fingerprint, client: createUpstashSyncKvClient(config) };
  }
  return cachedClient.client;
}
