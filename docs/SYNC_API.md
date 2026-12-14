# API Sinkronisasi Playlist & Lagu Disukai

Sinkronisasi playlist dan Liked Tracks lintas perangkat tanpa akun. Ruang sinkronisasi diidentifikasi oleh pasangan `syncId` (UUID v4) dan `syncSecret` (32 byte acak, base64url). Data disimpan di Vercel KV / Upstash Redis.

## Konfigurasi

Atur salah satu pasangan environment variable berikut di Vercel (prioritas dari atas):

| Prioritas | URL | Token |
| :--- | :--- | :--- |
| 1 | `KV_REST_API_URL` | `KV_REST_API_TOKEN` |
| 2 | `UPSTASH_REDIS_REST_URL` | `UPSTASH_REDIS_REST_TOKEN` |

Jika keduanya kosong, semua endpoint `/api/sync/*` membalas `503` dengan kode `sync_storage_unconfigured`. Jika Redis tidak dapat dijangkau, balasannya `503` dengan kode `sync_storage_unavailable`.

## Penyimpanan

| Key | Isi | TTL |
| :--- | :--- | :--- |
| `sync:meta:<syncId>` | `{ secretHash, createdAt, lastAccessedAt }` (`secretHash` = SHA-256 hex dari `syncSecret`) | 180 hari, diperpanjang setiap GET/POST sukses |
| `sync:data:<syncId>` | Dokumen sinkronisasi | 180 hari, diperpanjang setiap GET/POST sukses |

`syncSecret` tidak pernah disimpan dalam bentuk plaintext. Verifikasi memakai `crypto.timingSafeEqual`.

## Autentikasi

Semua endpoint selain `init` wajib menyertakan:

```
Authorization: Bearer <syncId>:<syncSecret>
```

Kredensial salah, tidak lengkap, atau ruang yang sudah kedaluwarsa dibalas `401`.

## Dokumen

```json
{
  "version": 3,
  "updatedAt": 1765750200000,
  "playlists": {
    "pl-1": { "name": "Malam Minggu", "trackIds": ["tidal:1", "tidal:2"], "updatedAt": 1765750100000 }
  },
  "likedTracks": {
    "tidal:1": { "title": "Lagu Satu", "artist": "Artis", "updatedAt": 1765750000000 },
    "tidal:2": { "deleted": true, "updatedAt": 1765750150000 }
  }
}
```

- `version` adalah nomor revisi dokumen. Naik 1 setiap kali isi dokumen berubah.
- `updatedAt` (epoch milidetik) adalah waktu perubahan terakhir di server.
- `playlists` dan `likedTracks` adalah objek dengan id sebagai key. Isi entri bebas, wajib berupa objek, dan selalu memiliki `updatedAt`.
- Entri `{ "deleted": true, "updatedAt": ... }` adalah tombstone penanda hapus. Tombstone yang lebih tua dari 180 hari dibersihkan otomatis.

## Endpoint

| Method | Path | Fungsi |
| :--- | :--- | :--- |
| `POST` | `/api/sync/init` | Membuat ruang sinkronisasi baru (HP pertama) |
| `GET` | `/api/sync` | Memverifikasi pairing key (HP kedua) dan memperpanjang TTL |
| `DELETE` | `/api/sync` | Menghapus ruang sinkronisasi beserta seluruh datanya |
| `GET` | `/api/sync/data` | Mengambil dokumen, mendukung `If-None-Match` |
| `POST` | `/api/sync/data` | Mengirim perubahan (`merge`) atau mengganti seluruh dokumen (`replace`) |

Semua respons menyertakan `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS`, `Access-Control-Allow-Headers: Content-Type, Authorization, If-None-Match`, `Access-Control-Expose-Headers: ETag`, dan `Cache-Control: private, no-store`.

### `POST /api/sync/init`

Tanpa body. Respons `201`:

```json
{
  "syncId": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "syncSecret": "q3x...43 karakter base64url",
  "pairingKey": "0f8fad5b-d9cb-469f-a165-70867728950e:q3x...",
  "authorization": "Bearer 0f8fad5b-d9cb-469f-a165-70867728950e:q3x...",
  "ttlSeconds": 15552000,
  "expiresAt": 1781302200000,
  "document": { "version": 1, "updatedAt": 1765750200000, "playlists": {}, "likedTracks": {} }
}
```

`syncSecret` hanya ditampilkan sekali. Bagikan `pairingKey` ke HP kedua (misalnya lewat QR code).

### `GET /api/sync`

Respons `200`: `{ syncId, createdAt, lastAccessedAt, ttlSeconds, expiresAt }`.

### `DELETE /api/sync`

Respons `200`: `{ "deleted": true, "syncId": "..." }`. Pairing key tidak dapat dipakai lagi setelahnya.

### `GET /api/sync/data`

Respons `200` berisi dokumen dengan header `ETag`. Kirim kembali nilai tersebut lewat `If-None-Match` untuk polling hemat kuota; jika dokumen belum berubah, server membalas `304` tanpa body.

### `POST /api/sync/data`

Batas body 2 MB. Lebih dari itu dibalas `413` (`payload_too_large`). Dokumen hasil penggabungan yang melebihi 2 MB juga dibalas `413` (`sync_document_too_large`).

**Mode `merge` (default).** Kirim hanya entri yang berubah:

```json
{
  "playlists": { "pl-1": { "name": "Malam Minggu", "trackIds": ["tidal:1"], "updatedAt": 1765750300000 } },
  "likedTracks": { "tidal:2": { "deleted": true, "updatedAt": 1765750300000 } }
}
```

Aturan penggabungan per entri adalah last-write-wins berdasarkan `updatedAt`:

- Entri baru selalu ditambahkan.
- Entri yang sudah ada hanya diganti bila `updatedAt` kiriman lebih besar. Jika sama atau lebih kecil, entri di server dipertahankan.
- `updatedAt` boleh berupa epoch milidetik atau string ISO 8601. Nilai kosong diisi waktu server, dan nilai di masa depan dipangkas ke waktu server.

Penulisan memakai compare-and-swap atomik (Lua) dengan retry otomatis, sehingga dua HP yang mengirim bersamaan tidak saling menimpa.

Respons `200`:

```json
{ "changed": true, "document": { "version": 4, "updatedAt": 1765750300500, "playlists": { }, "likedTracks": { } } }
```

`changed: false` berarti tidak ada entri yang lebih baru dari data server, dan `version` tidak berubah.

**Mode `replace`.** Mengganti seluruh isi dokumen (misalnya untuk pemulihan), wajib menyertakan `baseVersion`:

```json
{ "mode": "replace", "baseVersion": 4, "playlists": { }, "likedTracks": { } }
```

Jika `baseVersion` tidak sama dengan versi di server, respons `409` (`version_conflict`) berisi `currentVersion` dan `document` terbaru.

## Kode Error

| Status | Kode | Arti |
| :--- | :--- | :--- |
| 400 | `invalid_body`, `invalid_sync_payload`, `invalid_sync_mode`, `invalid_base_version`, `missing_base_version`, `invalid_sync_entry`, `invalid_sync_entry_id` | Body tidak valid |
| 401 | `missing_sync_credentials`, `invalid_sync_credentials` | Header Authorization tidak ada, salah, atau ruang sudah kedaluwarsa |
| 409 | `version_conflict` | `baseVersion` pada mode `replace` sudah usang |
| 409 | `sync_write_contention` | Terlalu banyak penulisan bersamaan, ulangi permintaan |
| 413 | `payload_too_large`, `sync_document_too_large`, `sync_too_many_entries` | Melebihi batas ukuran atau jumlah entri (20.000 per koleksi) |
| 429 | `rate_limited` | Melebihi batas permintaan per IP |
| 503 | `sync_storage_unconfigured`, `sync_storage_unavailable` | Redis belum dikonfigurasi atau tidak dapat dijangkau |

## Alur Dua HP

1. HP A memanggil `POST /api/sync/init`, menyimpan `pairingKey`, lalu mengirim playlist dan lagu disukai lokal lewat `POST /api/sync/data`.
2. HP B memasukkan `pairingKey`, memverifikasi lewat `GET /api/sync`, lalu mengambil dokumen dengan `GET /api/sync/data` dan menggabungkannya dengan data lokal (aturan `updatedAt` yang sama), kemudian mengirim entri lokal yang lebih baru lewat `POST /api/sync/data`.
3. Setiap perubahan lokal dikirim sebagai `merge`. Untuk menarik perubahan dari HP lain, panggil `GET /api/sync/data` dengan `If-None-Match`.
4. Hapus entri dengan mengirim tombstone `{ "deleted": true, "updatedAt": <sekarang> }`, bukan dengan menghilangkan key.
