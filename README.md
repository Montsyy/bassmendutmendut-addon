# bassnyamendutmendut (v4.2.0)

A **Private Admin-Only** BitChord addon and read-only public health dashboard for Tidal catalog resolution, multi-account pool telemetry, zero-proxy direct CDN audio streaming, and direct client-side FLAC download with embedded tags, designed for Vercel deployment.

## Architecture Overview (V4.2.0 Private Admin-Only)

1. **Read-Only Public Health Dashboard (`/`)**
   The public landing page displays anonymized system health (`Operational` / `Degraded` / `Offline`), overview metrics (Healthy Accounts, Average Latency, Routing Strategy, Stream Mode), the interactive Multi-Account Tidal Pipeline diagram, and anonymized account pool telemetry (`Pool #1`, `Pool #2`, `countryCode`, tier, latency) via `GET /api/public/status`. No manifest URLs, search/player/download controls, or `ADMIN_MANIFEST_KEY` secrets are exposed publicly.

2. **Private Tokenized BitChord Addon (`/u/<ADMIN_MANIFEST_KEY>/...`)**
   All BitChord protocol endpoints are scoped under `/u/<ADMIN_MANIFEST_KEY>/`:
   - Root `/manifest.json`, `/search`, `/stream/[id]`, `/dash/[id]`, and any invalid `/u/<wrong-token>/...` request return `403 Forbidden` (`{ "error": "Private addon. Admin access only." }`) with `Cache-Control: no-store`.
   - When `ADMIN_MANIFEST_KEY` is omitted, the backend derives a deterministic 32-character hex key via HMAC-SHA256 from `ADMIN_PASSWORD` (failing closed if neither is configured).

3. **Admin-Only Workspace (`/admin`) & Protected Web APIs (`x-admin-password`)**
   After logging in with `ADMIN_PASSWORD` on `/admin`, the administrator gets access to:
   - **Private BitChord Manifest URL & Base URL** (`GET /api/admin/manifest`) with one-click copy buttons.
   - **Catalog Search, Direct CDN Player & Tagged FLAC Downloader** (`GET /api/search`, `/api/track/[id]`, `/api/album/[id]`, `/api/artist/[id]`, `/api/playlist/[id]`, `/api/download`).
   - **Tidal Account Pool Management**: Parallel account health check, popup `Login dengan Tidal` (`login.tidal.com` device authorization), manual account entry, and Vercel auto-sync & redeploy (`/api/admin/vercel-sync`).

4. **Zero-Proxy Audio Delivery & Multi-Account Failover**
   Audio bytes never pass through Vercel Serverless Functions. Configured Tidal accounts rotate in round-robin order with an in-memory OAuth `access_token` cache (and optional Upstash Redis or Vercel KV token cache). On HTTP 401, 403, 429, geo-restrictions, or request timeout, the pool fails over automatically to the next healthy account.

5. **Multi-Stage Smart Track Search & Bilingual Matching (`v4.2.0`)**
   Incoming YouTube Music / BitChord queries are normalized (NFKC, noise-tag stripping, `feat.` extraction, bilingual `Japanese - English` / `Japanese (English)` splitting, and `X from Y` artist parsing) in `src/lib/search-matching.ts`, with multi-stage `/search/tracks` fallback, artist top-tracks fallback, duration-aware ranking, and variant penalties (`off vocal`, `tv size`, `live`, `karaoke`, etc.).

6. **Singapore Edge Region (`sin1`)**
   Configured in `vercel.json` with `sin1` deployment and `GET, OPTIONS` CORS headers for BitChord client access.

## Endpoints

### Public Read-Only Route

- `GET /api/public/status`: Sanitized public Tidal account pool health, latency, and pipeline routing status (60s in-memory + CDN `s-maxage=60` cache, zero credentials exposed).

### Private BitChord Protocol Routes (`/u/<ADMIN_MANIFEST_KEY>/...`)

- `GET /u/<ADMIN_MANIFEST_KEY>/manifest.json`: Dynamic runtime addon manifest (`origin` and `homepage` scoped to `<origin>/u/<ADMIN_MANIFEST_KEY>`).
- `GET /u/<ADMIN_MANIFEST_KEY>/search?q=...&quality=max`: BitChord track search (supports optional `title`, `artist`, `duration`, and `limit` query params for smart ranking & multi-stage fallback).
- `GET /u/<ADMIN_MANIFEST_KEY>/stream/[id]?quality=max`: Direct Tidal CDN stream URL (BTS) or `<origin>/u/<ADMIN_MANIFEST_KEY>/dash/[id].mpd` reference (MPEG-DASH).
- `GET /u/<ADMIN_MANIFEST_KEY>/dash/[id].mpd?quality=HI_RES_LOSSLESS`: Stateless MPEG-DASH MPD XML pointing directly to Tidal CDN segments.

### Locked Root Routes (Always `403 Forbidden`)

- `GET /manifest.json`, `GET /search`, `GET /stream/[id]`, `GET /dash/[id]` -> `403 Forbidden` (`{ "error": "Private addon. Admin access only." }`).

### Admin-Protected Web APIs (Require `x-admin-password` Header)

- `GET /api/admin/manifest`: Returns `manifestKey`, `baseUrl`, `manifestUrl`, `searchUrl`, `streamBaseUrl`, and `keySource`.
- `POST /api/admin/tidal-auth/health`: Parallel Tidal account OAuth & API health probe.
- `POST /api/admin/tidal-auth/device`: Tidal device login flow (`start` / `poll`).
- `POST /api/admin/vercel-sync`: Sync `TIDAL_ACCOUNTS` to Vercel Environment Variables and trigger redeploy.
- `GET /api/status`: Admin operational summary and tokenized manifest URL.
- `GET /api/search?q=...&type=tracks|albums`: Normalized track and album search.
- `GET /api/download?id=...&quality=LOSSLESS&mode=json|redirect`: Direct CDN download metadata or 302 redirect.
- `GET /api/track/[id]`, `GET /api/album/[id]`, `GET /api/artist/[id]`, `GET /api/playlist/[id]`: Normalized catalog metadata endpoints.

## Local Setup

### Prerequisites

- Node.js 20+
- npm
- At least one set of Tidal OAuth credentials (`clientId`, `clientSecret`, `refreshToken`)

### Installation

```bash
npm install
cp .env.example .env.local
```

Edit `.env.local` and set:

- `TIDAL_ACCOUNTS` (or `TIDAL_ACCOUNT_1`, `TIDAL_ACCOUNT_2`, ...)
- `ADMIN_PASSWORD`
- `ADMIN_MANIFEST_KEY` (recommended explicit secret token for `/u/<ADMIN_MANIFEST_KEY>/...`)

Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000` for the public read-only health dashboard, and `http://localhost:3000/admin` to authenticate and retrieve your private BitChord Manifest URL.

## Tidal Multi-Account JSON Format

You can configure one or multiple accounts using `TIDAL_ACCOUNTS` or indexed variables (`TIDAL_ACCOUNT_1`, `TIDAL_ACCOUNT_2`, ...).

### Option A: `TIDAL_ACCOUNTS` (JSON Array)

```json
[
  {
    "id": "primary-us",
    "clientId": "YOUR_CLIENT_ID",
    "clientSecret": "YOUR_CLIENT_SECRET",
    "refreshToken": "YOUR_REFRESH_TOKEN",
    "countryCode": "US"
  },
  {
    "id": "backup-id",
    "clientId": "YOUR_CLIENT_ID_2",
    "clientSecret": "YOUR_CLIENT_SECRET_2",
    "refreshToken": "YOUR_REFRESH_TOKEN_2",
    "countryCode": "ID"
  }
]
```

### Option B: Indexed Variables (`TIDAL_ACCOUNT_1`, `TIDAL_ACCOUNT_2`, ...)

Each indexed variable accepts either a JSON object string or a pipe-delimited string:

```env
TIDAL_ACCOUNT_1='{"id":"acc-1","clientId":"...","clientSecret":"...","refreshToken":"...","countryCode":"US"}'
TIDAL_ACCOUNT_2='CLIENT_ID|CLIENT_SECRET|REFRESH_TOKEN|ID'
```

### Optional Distributed OAuth Token Cache

To share refreshed Tidal OAuth access tokens across serverless instances:

- Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or
- Set `KV_REST_API_URL` and `KV_REST_API_TOKEN`

## Vercel Deployment Guide (`bassnyamendutmendut`)

1. Import this repository into Vercel with project name `bassnyamendutmendut`.
2. Open **Project Settings -> Environment Variables** in the Vercel dashboard.
3. Add `TIDAL_ACCOUNTS` (or `TIDAL_ACCOUNT_1`, `TIDAL_ACCOUNT_2`, ...), `ADMIN_PASSWORD`, and `ADMIN_MANIFEST_KEY` for Production, Preview, and Development environments.
4. Optionally add `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or Vercel KV) and `VERCEL_TOKEN` / `VERCEL_PROJECT_ID` for automatic account syncing.
5. Deploy. Vercel builds the Next.js App Router application in region `sin1`.
6. Open `https://<your-domain>` to verify the read-only public health dashboard, then log in at `https://<your-domain>/admin` to copy `<origin>/u/<ADMIN_MANIFEST_KEY>/manifest.json` into BitChord.

### Post-Deploy Verification & Rollback

- **Verify health:** `curl -sS https://<your-domain>/api/public/status` should return `"version": "4.2.0"` and `"status": "operational"` (or `"degraded"` if an account needs refresh).
- **Rollback (Vercel CLI):** Run `npx vercel rollback <previous-deployment-url>` or promote a previous production deployment in the Vercel Dashboard under **Deployments**.
