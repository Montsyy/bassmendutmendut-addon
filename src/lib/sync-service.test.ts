import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type * as SyncServiceModule from "./sync-service";
import type * as SyncKvModule from "./sync-kv";
import type * as PublicRateLimitModule from "./public-rate-limit";

const sync = (await import(
  new URL("./sync-service.ts", import.meta.url).href
)) as typeof SyncServiceModule;

const syncKv = (await import(
  new URL("./sync-kv.ts", import.meta.url).href
)) as typeof SyncKvModule;

const rateLimit = (await import(
  new URL("./public-rate-limit.ts", import.meta.url).href
)) as typeof PublicRateLimitModule;

const REPO_ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../.."
);

interface StoredValue {
  value: string;
  ttl: number;
}

class MemoryKv implements SyncServiceModule.SyncKvClient {
  store = new Map<string, StoredValue>();
  beforeCas: (() => void) | null = null;

  async get(key: string) {
    return this.store.get(key)?.value ?? null;
  }

  async setWithTtl(key: string, value: string, ttl: number, options?: { onlyIfAbsent?: boolean }) {
    if (options?.onlyIfAbsent && this.store.has(key)) return false;
    this.store.set(key, { value, ttl });
    return true;
  }

  async expire(key: string, ttl: number) {
    const existing = this.store.get(key);
    if (!existing) return false;
    existing.ttl = ttl;
    return true;
  }

  async del(keys: string[]) {
    let removed = 0;
    for (const key of keys) {
      if (this.store.delete(key)) removed += 1;
    }
    return removed;
  }

  async compareAndSwapPrefix(key: string, prefix: string, value: string, ttl: number) {
    const hook = this.beforeCas;
    this.beforeCas = null;
    hook?.();
    const current = this.store.get(key);
    if (!current) return "missing" as const;
    if (!current.value.startsWith(prefix)) return "conflict" as const;
    this.store.set(key, { value, ttl });
    return "ok" as const;
  }
}

const BASE = "https://bassnyamendutmendut.vercel.app";

function deps(kv: MemoryKv | null, now: () => number = () => 1_765_750_200_000) {
  return { getClient: () => kv, now };
}

function authHeader(pairingKey: string): Record<string, string> {
  return { Authorization: `Bearer ${pairingKey}` };
}

async function initSpace(kv: MemoryKv, now?: () => number) {
  const res = await sync.handleSyncInit(
    new Request(`${BASE}/api/sync/init`, { method: "POST" }),
    deps(kv, now)
  );
  assert.equal(res.status, 201);
  return (await res.json()) as {
    syncId: string;
    syncSecret: string;
    pairingKey: string;
    authorization: string;
    ttlSeconds: number;
    document: SyncServiceModule.SyncDocument;
  };
}

function postData(pairingKey: string, body: unknown, extraHeaders: Record<string, string> = {}) {
  return new Request(`${BASE}/api/sync/data`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeader(pairingKey),
      ...extraHeaders,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function getData(pairingKey: string, extraHeaders: Record<string, string> = {}) {
  return new Request(`${BASE}/api/sync/data`, {
    headers: { ...authHeader(pairingKey), ...extraHeaders },
  });
}

test("every sync endpoint returns 503 JSON when KV/Upstash env vars are missing", async () => {
  const unconfigured = deps(null);
  const responses = await Promise.all([
    sync.handleSyncInit(new Request(`${BASE}/api/sync/init`, { method: "POST" }), unconfigured),
    sync.handleSyncDataGet(getData("x:y"), unconfigured),
    sync.handleSyncDataPost(postData("x:y", { playlists: {} }), unconfigured),
    sync.handleSyncSpaceGet(new Request(`${BASE}/api/sync`), unconfigured),
    sync.handleSyncSpaceDelete(new Request(`${BASE}/api/sync`, { method: "DELETE" }), unconfigured),
  ]);

  for (const res of responses) {
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    const body = (await res.json()) as { code: string; message: string };
    assert.equal(body.code, "sync_storage_unconfigured");
    assert.match(body.message, /KV_REST_API_URL/);
    assert.match(body.message, /UPSTASH_REDIS_REST_URL/);
  }
});

test("storage failures surface as 503 instead of crashing", async () => {
  const broken = {
    getClient: () => {
      const failing = new MemoryKv();
      failing.get = async () => {
        throw new Error("connect ECONNREFUSED");
      };
      failing.setWithTtl = async () => {
        throw new Error("connect ECONNREFUSED");
      };
      return failing;
    },
  };

  const initRes = await sync.handleSyncInit(
    new Request(`${BASE}/api/sync/init`, { method: "POST" }),
    broken
  );
  assert.equal(initRes.status, 503);
  assert.equal(((await initRes.json()) as { code: string }).code, "sync_storage_unavailable");
});

test("resolveSyncKvConfig prefers KV_REST_API_* over UPSTASH_REDIS_REST_*", () => {
  assert.equal(syncKv.resolveSyncKvConfig({}), null);
  assert.equal(syncKv.resolveSyncKvConfig({ KV_REST_API_URL: "https://kv.example" }), null);

  assert.deepEqual(
    syncKv.resolveSyncKvConfig({
      KV_REST_API_URL: " https://kv.example ",
      KV_REST_API_TOKEN: "kv-token",
      UPSTASH_REDIS_REST_URL: "https://up.example",
      UPSTASH_REDIS_REST_TOKEN: "up-token",
    }),
    { url: "https://kv.example", token: "kv-token", source: "vercel-kv" }
  );

  assert.deepEqual(
    syncKv.resolveSyncKvConfig({
      KV_REST_API_URL: "https://kv.example",
      UPSTASH_REDIS_REST_URL: "https://up.example",
      UPSTASH_REDIS_REST_TOKEN: "up-token",
    }),
    { url: "https://up.example", token: "up-token", source: "upstash" }
  );
});

test("POST /api/sync/init stores only the SHA-256 secret hash with a 180-day TTL", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);

  assert.match(created.syncId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(Buffer.from(created.syncSecret, "base64url").length, 32);
  assert.equal(created.pairingKey, `${created.syncId}:${created.syncSecret}`);
  assert.equal(created.authorization, `Bearer ${created.pairingKey}`);
  assert.equal(created.ttlSeconds, 15_552_000);
  assert.deepEqual(created.document, {
    version: 1,
    updatedAt: 1_765_750_200_000,
    playlists: {},
    likedTracks: {},
  });

  const meta = kv.store.get(`sync:meta:${created.syncId}`);
  const data = kv.store.get(`sync:data:${created.syncId}`);
  assert.ok(meta && data);
  assert.equal(meta.ttl, 15_552_000);
  assert.equal(data.ttl, 15_552_000);
  assert.ok(!meta.value.includes(created.syncSecret));
  assert.deepEqual(JSON.parse(meta.value), {
    secretHash: sync.hashSyncSecret(created.syncSecret),
    createdAt: 1_765_750_200_000,
    lastAccessedAt: 1_765_750_200_000,
  });
  assert.ok(data.value.startsWith('{"version":1,'));
});

test("authorization rejects missing, malformed, and wrong credentials", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);

  const missing = await sync.handleSyncDataGet(new Request(`${BASE}/api/sync/data`), deps(kv));
  assert.equal(missing.status, 401);
  assert.equal(((await missing.json()) as { code: string }).code, "missing_sync_credentials");

  const malformed = await sync.handleSyncDataGet(getData("not-a-uuid:secret"), deps(kv));
  assert.equal(malformed.status, 401);

  const wrongSecret = await sync.handleSyncDataGet(
    getData(`${created.syncId}:${"A".repeat(43)}`),
    deps(kv)
  );
  assert.equal(wrongSecret.status, 401);
  assert.equal(((await wrongSecret.json()) as { code: string }).code, "invalid_sync_credentials");

  const unknownSpace = await sync.handleSyncDataGet(
    getData(`00000000-0000-4000-8000-000000000000:${created.syncSecret}`),
    deps(kv)
  );
  assert.equal(unknownSpace.status, 401);

  assert.equal(sync.verifySyncSecret(created.syncSecret, "zz"), false);
  assert.equal(sync.verifySyncSecret(created.syncSecret, sync.hashSyncSecret(created.syncSecret)), true);
  assert.deepEqual(
    sync.parseSyncAuthorization(`bearer ${created.syncId.toUpperCase()}:${created.syncSecret}`),
    { syncId: created.syncId, syncSecret: created.syncSecret }
  );
});

test("GET /api/sync/data returns ETag, honors If-None-Match with 304, and slides the TTL", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);
  kv.store.get(`sync:meta:${created.syncId}`)!.ttl = 10;
  kv.store.get(`sync:data:${created.syncId}`)!.ttl = 10;

  const later = 1_765_750_200_000 + 60_000;
  const res = await sync.handleSyncDataGet(getData(created.pairingKey), deps(kv, () => later));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Expose-Headers"), "ETag");
  assert.equal(res.headers.get("Access-Control-Allow-Methods"), "GET, POST, DELETE, OPTIONS");
  assert.equal(
    res.headers.get("Access-Control-Allow-Headers"),
    "Content-Type, Authorization, If-None-Match"
  );
  assert.match(res.headers.get("Cache-Control") ?? "", /no-store/);
  const etag = res.headers.get("ETag");
  assert.ok(etag);
  const doc = (await res.json()) as SyncServiceModule.SyncDocument;
  assert.equal(doc.version, 1);

  assert.equal(kv.store.get(`sync:meta:${created.syncId}`)!.ttl, 15_552_000);
  assert.equal(kv.store.get(`sync:data:${created.syncId}`)!.ttl, 15_552_000);
  assert.equal(
    JSON.parse(kv.store.get(`sync:meta:${created.syncId}`)!.value).lastAccessedAt,
    later
  );

  const notModified = await sync.handleSyncDataGet(
    getData(created.pairingKey, { "If-None-Match": `W/${etag}` }),
    deps(kv)
  );
  assert.equal(notModified.status, 304);
  assert.equal(notModified.headers.get("ETag"), etag);
  assert.equal(await notModified.text(), "");
});

test("POST /api/sync/data merges per entry with last-write-wins and tombstones across two phones", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);
  let clock = 1_765_750_200_000;
  const now = () => clock;

  clock += 1_000;
  const phoneA = await sync.handleSyncDataPost(
    postData(created.pairingKey, {
      playlists: {
        "pl-1": { name: "Night Drive", trackIds: ["t1", "t2"], updatedAt: clock - 10 },
      },
      likedTracks: {
        "tidal:111": { title: "Song A", updatedAt: clock - 10 },
      },
    }),
    deps(kv, now)
  );
  assert.equal(phoneA.status, 200);
  const afterA = (await phoneA.json()) as {
    changed: boolean;
    document: SyncServiceModule.SyncDocument;
  };
  assert.equal(afterA.changed, true);
  assert.equal(afterA.document.version, 2);
  assert.equal(afterA.document.updatedAt, clock);
  assert.deepEqual(afterA.document.playlists["pl-1"].trackIds, ["t1", "t2"]);

  clock += 1_000;
  const phoneBStale = await sync.handleSyncDataPost(
    postData(created.pairingKey, {
      playlists: {
        "pl-1": { name: "Old Name", trackIds: [], updatedAt: clock - 5_000 },
        "pl-2": { name: "Gym", trackIds: ["t9"], updatedAt: clock - 5 },
      },
      likedTracks: {
        "tidal:111": { deleted: true, title: "ignored", updatedAt: clock - 1 },
        "tidal:222": { title: "Song B", updatedAt: "2025-12-14T22:10:00.000Z" },
      },
    }),
    deps(kv, now)
  );
  const afterB = (await phoneBStale.json()) as {
    changed: boolean;
    document: SyncServiceModule.SyncDocument;
  };
  assert.equal(afterB.changed, true);
  assert.equal(afterB.document.version, 3);
  assert.equal(afterB.document.playlists["pl-1"].name, "Night Drive");
  assert.equal(afterB.document.playlists["pl-2"].name, "Gym");
  assert.deepEqual(afterB.document.likedTracks["tidal:111"], {
    deleted: true,
    updatedAt: clock - 1,
  });
  assert.equal(
    afterB.document.likedTracks["tidal:222"].updatedAt,
    Date.parse("2025-12-14T22:10:00.000Z")
  );

  const replay = await sync.handleSyncDataPost(
    postData(created.pairingKey, {
      playlists: { "pl-2": { name: "Gym", trackIds: ["t9"], updatedAt: clock - 5 } },
    }),
    deps(kv, now)
  );
  const replayBody = (await replay.json()) as {
    changed: boolean;
    document: SyncServiceModule.SyncDocument;
  };
  assert.equal(replayBody.changed, false);
  assert.equal(replayBody.document.version, 3);

  const future = await sync.handleSyncDataPost(
    postData(created.pairingKey, {
      playlists: { "pl-3": { name: "Clock Skew", updatedAt: clock + 9_999_999 } },
    }),
    deps(kv, now)
  );
  const futureBody = (await future.json()) as { document: SyncServiceModule.SyncDocument };
  assert.equal(futureBody.document.playlists["pl-3"].updatedAt, clock);
});

test("merge retries automatically when another phone writes between read and compare-and-swap", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);
  const dataKey = `sync:data:${created.syncId}`;

  kv.beforeCas = () => {
    const current = JSON.parse(kv.store.get(dataKey)!.value) as SyncServiceModule.SyncDocument;
    const concurrent: SyncServiceModule.SyncDocument = {
      ...current,
      version: current.version + 1,
      likedTracks: { "tidal:777": { title: "Concurrent", updatedAt: 5 } },
    };
    kv.store.get(dataKey)!.value = sync.serializeSyncDocument(concurrent);
  };

  const res = await sync.handleSyncDataPost(
    postData(created.pairingKey, { playlists: { "pl-1": { name: "Mine", updatedAt: 10 } } }),
    deps(kv)
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { document: SyncServiceModule.SyncDocument };
  assert.equal(body.document.version, 3);
  assert.equal(body.document.playlists["pl-1"].name, "Mine");
  assert.equal(body.document.likedTracks["tidal:777"].title, "Concurrent");
});

test("replace mode enforces baseVersion and returns 409 with the current document on conflict", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);

  const conflict = await sync.handleSyncDataPost(
    postData(created.pairingKey, { mode: "replace", baseVersion: 7, playlists: {}, likedTracks: {} }),
    deps(kv)
  );
  assert.equal(conflict.status, 409);
  assert.ok(conflict.headers.get("ETag"));
  const conflictBody = (await conflict.json()) as {
    code: string;
    currentVersion: number;
    document: SyncServiceModule.SyncDocument;
  };
  assert.equal(conflictBody.code, "version_conflict");
  assert.equal(conflictBody.currentVersion, 1);
  assert.equal(conflictBody.document.version, 1);

  const missingBase = await sync.handleSyncDataPost(
    postData(created.pairingKey, { mode: "replace", playlists: {} }),
    deps(kv)
  );
  assert.equal(missingBase.status, 400);

  const replaced = await sync.handleSyncDataPost(
    postData(created.pairingKey, {
      mode: "replace",
      baseVersion: 1,
      playlists: { "pl-x": { name: "Restored", updatedAt: 1 } },
      likedTracks: {},
    }),
    deps(kv)
  );
  assert.equal(replaced.status, 200);
  const replacedBody = (await replaced.json()) as { document: SyncServiceModule.SyncDocument };
  assert.equal(replacedBody.document.version, 2);
  assert.deepEqual(Object.keys(replacedBody.document.playlists), ["pl-x"]);
});

test("POST rejects payloads above 2 MB with 413 and invalid bodies with 400", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);

  const declared = await sync.handleSyncDataPost(
    postData(created.pairingKey, { playlists: {} }, { "Content-Length": String(2 * 1024 * 1024 + 1) }),
    deps(kv)
  );
  assert.equal(declared.status, 413);

  const huge = JSON.stringify({
    playlists: { big: { blob: "x".repeat(2 * 1024 * 1024), updatedAt: 1 } },
  });
  const chunked = new Request(`${BASE}/api/sync/data`, {
    method: "POST",
    headers: authHeader(created.pairingKey),
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(huge));
        controller.close();
      },
    }),
    duplex: "half",
  } as RequestInit & { duplex: "half" });
  const streamed = await sync.handleSyncDataPost(chunked, deps(kv));
  assert.equal(streamed.status, 413);
  assert.equal(((await streamed.json()) as { code: string }).code, "payload_too_large");

  const notJson = await sync.handleSyncDataPost(postData(created.pairingKey, "{oops"), deps(kv));
  assert.equal(notJson.status, 400);

  const badCollection = await sync.handleSyncDataPost(
    postData(created.pairingKey, { playlists: ["a"] }),
    deps(kv)
  );
  assert.equal(badCollection.status, 400);

  const protoKey = await sync.handleSyncDataPost(
    postData(created.pairingKey, '{"playlists":{"__proto__":{"name":"x"}}}'),
    deps(kv)
  );
  assert.equal(protoKey.status, 400);

  const empty = await sync.handleSyncDataPost(postData(created.pairingKey, {}), deps(kv));
  assert.equal(empty.status, 400);
});

test("GET /api/sync verifies pairing and DELETE /api/sync wipes both keys", async () => {
  const kv = new MemoryKv();
  const created = await initSpace(kv);

  const info = await sync.handleSyncSpaceGet(
    new Request(`${BASE}/api/sync`, { headers: authHeader(created.pairingKey) }),
    deps(kv)
  );
  assert.equal(info.status, 200);
  const infoBody = (await info.json()) as { syncId: string; ttlSeconds: number };
  assert.equal(infoBody.syncId, created.syncId);
  assert.equal(infoBody.ttlSeconds, 15_552_000);

  const removed = await sync.handleSyncSpaceDelete(
    new Request(`${BASE}/api/sync`, { method: "DELETE", headers: authHeader(created.pairingKey) }),
    deps(kv)
  );
  assert.equal(removed.status, 200);
  assert.equal(kv.store.size, 0);

  const afterDelete = await sync.handleSyncDataGet(getData(created.pairingKey), deps(kv));
  assert.equal(afterDelete.status, 401);
});

test("mergeSyncCollection prunes tombstones older than the retention window", () => {
  const now = 1_765_750_200_000;
  const { merged, changed } = sync.mergeSyncCollection(
    {
      old: { deleted: true, updatedAt: now - 15_552_000_000 - 1 },
      fresh: { deleted: true, updatedAt: now - 1_000 },
      keep: { name: "x", updatedAt: 1 },
    },
    {},
    now
  );
  assert.equal(changed, true);
  assert.deepEqual(Object.keys(merged).sort(), ["fresh", "keep"]);
});

test("sync rate-limit scopes exist and vercel.json does not clobber /api/sync CORS", () => {
  rateLimit.resetPublicRateLimitStore();
  for (let i = 0; i < 10; i += 1) {
    assert.equal(rateLimit.checkPublicRateLimit("10.0.0.1", "sync-init").allowed, true);
  }
  assert.equal(rateLimit.checkPublicRateLimit("10.0.0.1", "sync-init").allowed, false);
  assert.equal(rateLimit.checkPublicRateLimit("10.0.0.1", "sync").allowed, true);
  rateLimit.resetPublicRateLimitStore();

  const vercel = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "vercel.json"), "utf8")) as {
    rewrites?: unknown[];
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  assert.equal(vercel.rewrites, undefined);

  const globalRule = vercel.headers.find((rule) => rule.source === "/((?!api/sync).*)");
  const syncRule = vercel.headers.find((rule) => rule.source === "/api/sync/:path*");
  assert.ok(globalRule && syncRule);
  const syncHeaders = Object.fromEntries(syncRule.headers.map((h) => [h.key, h.value]));
  assert.equal(syncHeaders["Access-Control-Allow-Methods"], "GET, POST, DELETE, OPTIONS");
  assert.equal(syncHeaders["Access-Control-Expose-Headers"], "ETag");

  for (const route of ["init", "data"]) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, "src/app/api/sync", route, "route.ts")));
  }
  assert.ok(fs.existsSync(path.join(REPO_ROOT, "src/app/api/sync/route.ts")));
});
