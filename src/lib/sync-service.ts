import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const SYNC_TTL_SECONDS = 15_552_000;
export const SYNC_MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
export const SYNC_MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const SYNC_MAX_ENTRIES_PER_COLLECTION = 20_000;
export const SYNC_MAX_ENTRY_ID_LENGTH = 256;
export const SYNC_WRITE_MAX_ATTEMPTS = 8;

export const SYNC_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, If-None-Match",
  "Access-Control-Expose-Headers": "ETag",
  "Access-Control-Max-Age": "86400",
};

const SYNC_NO_STORE = "private, no-store";
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const SECRET_HASH_PATTERN = /^[0-9a-f]{64}$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const DUMMY_SECRET_HASH = Buffer.alloc(32);

export type SyncCasResult = "ok" | "conflict" | "missing";

export interface SyncKvClient {
  get(key: string): Promise<string | null>;
  setWithTtl(
    key: string,
    value: string,
    ttlSeconds: number,
    options?: { onlyIfAbsent?: boolean }
  ): Promise<boolean>;
  expire(key: string, ttlSeconds: number): Promise<boolean>;
  del(keys: string[]): Promise<number>;
  compareAndSwapPrefix(
    key: string,
    expectedPrefix: string,
    value: string,
    ttlSeconds: number
  ): Promise<SyncCasResult>;
}

export interface SyncMeta {
  secretHash: string;
  createdAt: number;
  lastAccessedAt: number;
}

export interface SyncEntry {
  updatedAt: number;
  deleted?: boolean;
  [field: string]: unknown;
}

export type SyncCollection = Record<string, SyncEntry>;

export interface SyncDocument {
  version: number;
  updatedAt: number;
  playlists: SyncCollection;
  likedTracks: SyncCollection;
}

export interface SyncHandlerDeps {
  getClient: () => SyncKvClient | null;
  now?: () => number;
}

export class SyncHttpError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;
  headers?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    extra?: { details?: Record<string, unknown>; headers?: Record<string, string> }
  ) {
    super(message);
    this.name = "SyncHttpError";
    this.status = status;
    this.code = code;
    this.details = extra?.details;
    this.headers = extra?.headers;
  }
}

export function syncMetaKey(syncId: string): string {
  return `sync:meta:${syncId}`;
}

export function syncDataKey(syncId: string): string {
  return `sync:data:${syncId}`;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function hashSyncSecret(syncSecret: string): string {
  return sha256(syncSecret).toString("hex");
}

export function generateSyncCredentials(): { syncId: string; syncSecret: string } {
  return {
    syncId: randomUUID(),
    syncSecret: randomBytes(32).toString("base64url"),
  };
}

export function parseSyncAuthorization(
  header: string | null | undefined
): { syncId: string; syncSecret: string } | null {
  if (!header) return null;
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return null;

  const token = match[1];
  const separator = token.indexOf(":");
  if (separator <= 0) return null;

  const syncId = token.slice(0, separator).toLowerCase();
  const syncSecret = token.slice(separator + 1);
  if (!UUID_V4_PATTERN.test(syncId) || !SECRET_PATTERN.test(syncSecret)) {
    return null;
  }

  return { syncId, syncSecret };
}

export function verifySyncSecret(syncSecret: string, secretHashHex: string | null | undefined): boolean {
  const provided = sha256(syncSecret);
  const storedHex =
    typeof secretHashHex === "string" && SECRET_HASH_PATTERN.test(secretHashHex)
      ? secretHashHex
      : null;
  const stored = storedHex ? Buffer.from(storedHex, "hex") : DUMMY_SECRET_HASH;
  const equal = timingSafeEqual(provided, stored);
  return storedHex !== null && equal;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseSyncMeta(raw: string | null): SyncMeta | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !isPlainObject(parsed) ||
      typeof parsed.secretHash !== "string" ||
      !SECRET_HASH_PATTERN.test(parsed.secretHash) ||
      !isFiniteNumber(parsed.createdAt) ||
      !isFiniteNumber(parsed.lastAccessedAt)
    ) {
      return null;
    }
    return {
      secretHash: parsed.secretHash,
      createdAt: parsed.createdAt,
      lastAccessedAt: parsed.lastAccessedAt,
    };
  } catch {
    return null;
  }
}

export function createInitialSyncDocument(now: number): SyncDocument {
  return {
    version: 1,
    updatedAt: now,
    playlists: {},
    likedTracks: {},
  };
}

export function serializeSyncDocument(doc: SyncDocument): string {
  return JSON.stringify({
    version: doc.version,
    updatedAt: doc.updatedAt,
    playlists: doc.playlists,
    likedTracks: doc.likedTracks,
  });
}

export function syncVersionPrefix(version: number): string {
  return `{"version":${version},`;
}

function isStoredCollection(value: unknown): value is SyncCollection {
  if (!isPlainObject(value)) return false;
  for (const entry of Object.values(value)) {
    if (!isPlainObject(entry) || !isFiniteNumber(entry.updatedAt)) return false;
  }
  return true;
}

export function parseSyncDocument(raw: string | null): SyncDocument | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !isPlainObject(parsed) ||
      !Number.isSafeInteger(parsed.version) ||
      (parsed.version as number) < 1 ||
      !isFiniteNumber(parsed.updatedAt) ||
      !isStoredCollection(parsed.playlists) ||
      !isStoredCollection(parsed.likedTracks)
    ) {
      return null;
    }
    return {
      version: parsed.version as number,
      updatedAt: parsed.updatedAt,
      playlists: parsed.playlists,
      likedTracks: parsed.likedTracks,
    };
  } catch {
    return null;
  }
}

export function computeSyncEtag(raw: string, version: number): string {
  return `"${version}-${sha256(raw).toString("hex").slice(0, 24)}"`;
}

export function syncEtagMatches(ifNoneMatch: string | null | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === "*") return true;
  const normalizedEtag = etag.replace(/^W\//, "");
  return trimmed
    .split(",")
    .map((candidate) => candidate.trim().replace(/^W\//, ""))
    .some((candidate) => candidate === normalizedEtag);
}

function resolveEntryTimestamp(value: unknown, now: number): number {
  let parsed: number | null = null;
  if (isFiniteNumber(value)) {
    parsed = value;
  } else if (typeof value === "string" && value.trim()) {
    const fromString = Number.isNaN(Number(value)) ? Date.parse(value) : Number(value);
    parsed = Number.isFinite(fromString) ? fromString : null;
  }

  if (parsed === null || parsed <= 0) return now;
  return Math.min(Math.floor(parsed), now);
}

export function normalizeIncomingCollection(
  value: unknown,
  field: "playlists" | "likedTracks",
  now: number
): SyncCollection {
  if (value === undefined || value === null) return {};
  if (!isPlainObject(value)) {
    throw new SyncHttpError(
      400,
      "invalid_sync_payload",
      `Field ${field} harus berupa objek dengan id sebagai key.`
    );
  }

  const entries = Object.entries(value);
  if (entries.length > SYNC_MAX_ENTRIES_PER_COLLECTION) {
    throw new SyncHttpError(
      413,
      "sync_too_many_entries",
      `Field ${field} melebihi batas ${SYNC_MAX_ENTRIES_PER_COLLECTION} entri.`
    );
  }

  const normalized: SyncCollection = {};
  for (const [id, entry] of entries) {
    if (
      id.length === 0 ||
      id.length > SYNC_MAX_ENTRY_ID_LENGTH ||
      id === "__proto__" ||
      CONTROL_CHAR_PATTERN.test(id)
    ) {
      throw new SyncHttpError(
        400,
        "invalid_sync_entry_id",
        `Id entri pada ${field} tidak valid.`
      );
    }

    if (!isPlainObject(entry)) {
      throw new SyncHttpError(
        400,
        "invalid_sync_entry",
        `Entri ${field}["${id}"] harus berupa objek.`
      );
    }

    const updatedAt = resolveEntryTimestamp(entry.updatedAt, now);
    if (entry.deleted === true) {
      normalized[id] = { deleted: true, updatedAt };
      continue;
    }

    const rest: Record<string, unknown> = { ...entry };
    delete rest.deleted;
    normalized[id] = { ...rest, updatedAt };
  }

  return normalized;
}

export function mergeSyncCollection(
  current: SyncCollection,
  incoming: SyncCollection,
  now: number,
  tombstoneTtlMs: number = SYNC_TTL_SECONDS * 1000
): { merged: SyncCollection; changed: boolean } {
  const merged: SyncCollection = { ...current };
  let changed = false;

  for (const [id, entry] of Object.entries(incoming)) {
    const existing = Object.hasOwn(merged, id) ? merged[id] : undefined;
    if (!existing || entry.updatedAt > existing.updatedAt) {
      merged[id] = entry;
      changed = true;
    }
  }

  for (const [id, entry] of Object.entries(merged)) {
    if (entry.deleted === true && now - entry.updatedAt > tombstoneTtlMs) {
      delete merged[id];
      changed = true;
    }
  }

  return { merged, changed };
}

function contentionBackoff(attempt: number): Promise<void> {
  const delayMs = Math.min(400, 15 * 2 ** attempt) * (0.5 + Math.random());
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function byteLength(value: string): number {
  return Buffer.byteLength(value, "utf8");
}

function baseHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...SYNC_CORS_HEADERS,
    "Cache-Control": SYNC_NO_STORE,
    Vary: "Authorization",
    ...(extra ?? {}),
  };
}

function syncRawJson(body: string, status: number, extra?: Record<string, string>): Response {
  return new Response(body, {
    status,
    headers: baseHeaders({
      "Content-Type": "application/json; charset=utf-8",
      ...(extra ?? {}),
    }),
  });
}

function syncJson(data: unknown, status: number, extra?: Record<string, string>): Response {
  return syncRawJson(JSON.stringify(data), status, extra);
}

export function syncErrorResponse(
  status: number,
  code: string,
  message: string,
  extra?: { details?: Record<string, unknown>; headers?: Record<string, string> }
): Response {
  return syncJson(
    { error: code, code, message, ...(extra?.details ?? {}) },
    status,
    extra?.headers
  );
}

export function syncOptionsResponse(): Response {
  return new Response(null, { status: 204, headers: baseHeaders() });
}

export function syncRateLimitedResponse(retryAfterSeconds: number): Response {
  return syncErrorResponse(
    429,
    "rate_limited",
    "Terlalu banyak permintaan sinkronisasi. Silakan coba lagi sebentar.",
    { headers: { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))) } }
  );
}

function unconfiguredResponse(): Response {
  return syncErrorResponse(
    503,
    "sync_storage_unconfigured",
    "Penyimpanan sinkronisasi belum dikonfigurasi. Atur KV_REST_API_URL dan KV_REST_API_TOKEN (Vercel KV) atau UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN (Upstash Redis)."
  );
}

function toErrorResponse(err: unknown): Response {
  if (err instanceof SyncHttpError) {
    return syncErrorResponse(err.status, err.code, err.message, {
      details: err.details,
      headers: err.headers,
    });
  }

  console.error("[sync] storage error:", err instanceof Error ? err.message : err);
  return syncErrorResponse(
    503,
    "sync_storage_unavailable",
    "Penyimpanan sinkronisasi sedang tidak dapat dijangkau. Silakan coba lagi."
  );
}

async function runWithClient(
  deps: SyncHandlerDeps,
  handler: (client: SyncKvClient, now: number) => Promise<Response>
): Promise<Response> {
  let client: SyncKvClient | null;
  try {
    client = deps.getClient();
  } catch (err) {
    return toErrorResponse(err);
  }
  if (!client) return unconfiguredResponse();

  try {
    return await handler(client, (deps.now ?? Date.now)());
  } catch (err) {
    return toErrorResponse(err);
  }
}

function invalidCredentials(): SyncHttpError {
  return new SyncHttpError(
    401,
    "invalid_sync_credentials",
    "Pairing key tidak valid atau ruang sinkronisasi sudah kedaluwarsa.",
    { headers: { "WWW-Authenticate": 'Bearer realm="sync"' } }
  );
}

async function authenticate(
  req: Request,
  client: SyncKvClient
): Promise<{ syncId: string; meta: SyncMeta }> {
  const credentials = parseSyncAuthorization(req.headers.get("authorization"));
  if (!credentials) {
    throw new SyncHttpError(
      401,
      "missing_sync_credentials",
      "Header Authorization: Bearer <syncId>:<syncSecret> wajib diisi.",
      { headers: { "WWW-Authenticate": 'Bearer realm="sync"' } }
    );
  }

  const meta = parseSyncMeta(await client.get(syncMetaKey(credentials.syncId)));
  const valid = verifySyncSecret(credentials.syncSecret, meta?.secretHash);
  if (!meta || !valid) throw invalidCredentials();

  return { syncId: credentials.syncId, meta };
}

async function touchSpace(
  client: SyncKvClient,
  syncId: string,
  meta: SyncMeta,
  now: number
): Promise<SyncMeta> {
  const nextMeta: SyncMeta = { ...meta, lastAccessedAt: now };
  await Promise.all([
    client.setWithTtl(syncMetaKey(syncId), JSON.stringify(nextMeta), SYNC_TTL_SECONDS),
    client.expire(syncDataKey(syncId), SYNC_TTL_SECONDS),
  ]);
  return nextMeta;
}

async function loadDocument(
  client: SyncKvClient,
  syncId: string,
  now: number
): Promise<{ doc: SyncDocument; raw: string }> {
  const key = syncDataKey(syncId);
  let raw = await client.get(key);
  if (raw === null) {
    const initial = serializeSyncDocument(createInitialSyncDocument(now));
    await client.setWithTtl(key, initial, SYNC_TTL_SECONDS, { onlyIfAbsent: true });
    raw = (await client.get(key)) ?? initial;
  }

  const doc = parseSyncDocument(raw);
  if (!doc || !raw.startsWith(syncVersionPrefix(doc.version))) {
    throw new SyncHttpError(
      500,
      "sync_document_corrupted",
      "Dokumen sinkronisasi rusak. Hapus ruang sinkronisasi lalu lakukan pairing ulang."
    );
  }

  return { doc, raw };
}

function assertDeclaredLength(req: Request): void {
  const declared = req.headers.get("content-length");
  if (declared && Number(declared) > SYNC_MAX_PAYLOAD_BYTES) {
    throw payloadTooLarge();
  }
}

function payloadTooLarge(): SyncHttpError {
  return new SyncHttpError(
    413,
    "payload_too_large",
    `Payload sinkronisasi melebihi batas ${SYNC_MAX_PAYLOAD_BYTES} byte (2 MB).`
  );
}

async function readJsonBody(req: Request): Promise<unknown> {
  assertDeclaredLength(req);
  if (!req.body) {
    throw new SyncHttpError(400, "invalid_body", "Body permintaan wajib berupa JSON.");
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > SYNC_MAX_PAYLOAD_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw payloadTooLarge();
    }
    chunks.push(value);
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    throw new SyncHttpError(400, "invalid_body", "Body permintaan harus berupa teks UTF-8.");
  }

  if (!text.trim()) {
    throw new SyncHttpError(400, "invalid_body", "Body permintaan wajib berupa JSON.");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new SyncHttpError(400, "invalid_body", "Body permintaan bukan JSON yang valid.");
  }
}

export async function handleSyncInit(_req: Request, deps: SyncHandlerDeps): Promise<Response> {
  return runWithClient(deps, async (client, now) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { syncId, syncSecret } = generateSyncCredentials();
      const meta: SyncMeta = {
        secretHash: hashSyncSecret(syncSecret),
        createdAt: now,
        lastAccessedAt: now,
      };

      const created = await client.setWithTtl(
        syncMetaKey(syncId),
        JSON.stringify(meta),
        SYNC_TTL_SECONDS,
        { onlyIfAbsent: true }
      );
      if (!created) continue;

      const doc = createInitialSyncDocument(now);
      const raw = serializeSyncDocument(doc);
      await client.setWithTtl(syncDataKey(syncId), raw, SYNC_TTL_SECONDS);

      return syncJson(
        {
          syncId,
          syncSecret,
          pairingKey: `${syncId}:${syncSecret}`,
          authorization: `Bearer ${syncId}:${syncSecret}`,
          ttlSeconds: SYNC_TTL_SECONDS,
          expiresAt: now + SYNC_TTL_SECONDS * 1000,
          document: doc,
        },
        201,
        { ETag: computeSyncEtag(raw, doc.version) }
      );
    }

    throw new SyncHttpError(
      503,
      "sync_init_failed",
      "Gagal membuat ruang sinkronisasi baru. Silakan coba lagi."
    );
  });
}

export async function handleSyncSpaceGet(req: Request, deps: SyncHandlerDeps): Promise<Response> {
  return runWithClient(deps, async (client, now) => {
    const { syncId, meta } = await authenticate(req, client);
    const touched = await touchSpace(client, syncId, meta, now);
    return syncJson(
      {
        syncId,
        createdAt: touched.createdAt,
        lastAccessedAt: touched.lastAccessedAt,
        ttlSeconds: SYNC_TTL_SECONDS,
        expiresAt: now + SYNC_TTL_SECONDS * 1000,
      },
      200
    );
  });
}

export async function handleSyncSpaceDelete(req: Request, deps: SyncHandlerDeps): Promise<Response> {
  return runWithClient(deps, async (client) => {
    const { syncId } = await authenticate(req, client);
    await client.del([syncMetaKey(syncId), syncDataKey(syncId)]);
    return syncJson({ deleted: true, syncId }, 200);
  });
}

export async function handleSyncDataGet(req: Request, deps: SyncHandlerDeps): Promise<Response> {
  return runWithClient(deps, async (client, now) => {
    const { syncId, meta } = await authenticate(req, client);
    const { doc, raw } = await loadDocument(client, syncId, now);
    await touchSpace(client, syncId, meta, now);

    const etag = computeSyncEtag(raw, doc.version);
    if (syncEtagMatches(req.headers.get("if-none-match"), etag)) {
      return new Response(null, { status: 304, headers: baseHeaders({ ETag: etag }) });
    }

    return syncRawJson(raw, 200, { ETag: etag });
  });
}

interface ParsedSyncWrite {
  mode: "merge" | "replace";
  baseVersion: number | null;
  playlists: SyncCollection;
  likedTracks: SyncCollection;
}

function parseSyncWrite(body: unknown, now: number): ParsedSyncWrite {
  if (!isPlainObject(body)) {
    throw new SyncHttpError(400, "invalid_sync_payload", "Body permintaan harus berupa objek JSON.");
  }

  const rawMode = body.mode ?? "merge";
  if (rawMode !== "merge" && rawMode !== "replace") {
    throw new SyncHttpError(400, "invalid_sync_mode", 'Field mode harus "merge" atau "replace".');
  }

  let baseVersion: number | null = null;
  if (body.baseVersion !== undefined && body.baseVersion !== null) {
    if (!Number.isSafeInteger(body.baseVersion) || (body.baseVersion as number) < 1) {
      throw new SyncHttpError(400, "invalid_base_version", "Field baseVersion harus bilangan bulat positif.");
    }
    baseVersion = body.baseVersion as number;
  }

  if (rawMode === "replace" && baseVersion === null) {
    throw new SyncHttpError(400, "missing_base_version", 'Mode "replace" wajib menyertakan baseVersion.');
  }

  if (body.playlists === undefined && body.likedTracks === undefined) {
    throw new SyncHttpError(
      400,
      "invalid_sync_payload",
      "Body permintaan wajib berisi field playlists dan/atau likedTracks."
    );
  }

  return {
    mode: rawMode,
    baseVersion,
    playlists: normalizeIncomingCollection(body.playlists, "playlists", now),
    likedTracks: normalizeIncomingCollection(body.likedTracks, "likedTracks", now),
  };
}

function versionConflict(doc: SyncDocument, raw: string): SyncHttpError {
  return new SyncHttpError(
    409,
    "version_conflict",
    "Versi dokumen di server sudah berubah. Ambil data terbaru lalu kirim ulang perubahan.",
    {
      details: { currentVersion: doc.version, document: doc },
      headers: { ETag: computeSyncEtag(raw, doc.version) },
    }
  );
}

export async function handleSyncDataPost(req: Request, deps: SyncHandlerDeps): Promise<Response> {
  return runWithClient(deps, async (client, now) => {
    assertDeclaredLength(req);
    const { syncId, meta } = await authenticate(req, client);
    const write = parseSyncWrite(await readJsonBody(req), now);

    for (let attempt = 0; attempt < SYNC_WRITE_MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 0) await contentionBackoff(attempt);
      const { doc, raw } = await loadDocument(client, syncId, now);

      if (write.mode === "replace" && write.baseVersion !== doc.version) {
        throw versionConflict(doc, raw);
      }

      let next: SyncDocument;
      if (write.mode === "replace") {
        next = {
          version: doc.version + 1,
          updatedAt: now,
          playlists: write.playlists,
          likedTracks: write.likedTracks,
        };
      } else {
        const playlists = mergeSyncCollection(doc.playlists, write.playlists, now);
        const likedTracks = mergeSyncCollection(doc.likedTracks, write.likedTracks, now);
        if (!playlists.changed && !likedTracks.changed) {
          await touchSpace(client, syncId, meta, now);
          return syncRawJson(
            `{"changed":false,"document":${raw}}`,
            200,
            { ETag: computeSyncEtag(raw, doc.version) }
          );
        }
        next = {
          version: doc.version + 1,
          updatedAt: now,
          playlists: playlists.merged,
          likedTracks: likedTracks.merged,
        };
      }

      const nextRaw = serializeSyncDocument(next);
      if (byteLength(nextRaw) > SYNC_MAX_DOCUMENT_BYTES) {
        throw new SyncHttpError(
          413,
          "sync_document_too_large",
          `Dokumen sinkronisasi hasil penggabungan melebihi batas ${SYNC_MAX_DOCUMENT_BYTES} byte (2 MB).`
        );
      }

      const result = await client.compareAndSwapPrefix(
        syncDataKey(syncId),
        syncVersionPrefix(doc.version),
        nextRaw,
        SYNC_TTL_SECONDS
      );

      if (result === "ok") {
        await touchSpace(client, syncId, meta, now);
        return syncRawJson(
          `{"changed":true,"document":${nextRaw}}`,
          200,
          { ETag: computeSyncEtag(nextRaw, next.version) }
        );
      }

      if (result === "conflict" && write.mode === "replace") {
        const latest = await loadDocument(client, syncId, now);
        throw versionConflict(latest.doc, latest.raw);
      }
    }

    throw new SyncHttpError(
      409,
      "sync_write_contention",
      "Terlalu banyak perubahan bersamaan pada ruang sinkronisasi ini. Silakan coba lagi."
    );
  });
}
