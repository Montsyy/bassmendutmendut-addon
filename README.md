# bassnyamendutmendut (v2.0)

A BitChord addon and minimalist web dashboard for Tidal catalog search, normalized metadata resolution, multi-account pool health telemetry, zero-proxy direct audio streaming, and direct client-side download, designed for Vercel deployment.

## Architecture Overview

1. **Zero-Proxy Audio Delivery**
   Audio bytes never pass through Vercel Serverless Functions. The backend authenticates with Tidal, resolves the playback manifest (`application/vnd.tidal.bts` or `application/dash+xml` for `HI_RES_LOSSLESS`), decodes the direct Tidal CDN URLs or MPD payload, and hands them directly to the client or BitChord player. This eliminates serverless bandwidth bottlenecks and preserves edge performance.

2. **Dynamic Runtime Manifest (`/manifest.json`)**
   The addon manifest is generated dynamically per request using `x-forwarded-proto` and `x-forwarded-host` (falling back to `host`, `VERCEL_URL`, or `http://localhost:3000`). No domain name is hardcoded, so preview deployments, custom domains, and local development servers resolve their own `/manifest.json` URL automatically.

3. **Multi-Account Round-Robin and Automatic Failover**
   Configured Tidal accounts are rotated in round-robin order with an in-memory OAuth `access_token` cache (and optional Upstash Redis or Vercel KV shared cache). If an account encounters HTTP 401, 403, 429, geo-restrictions, or exceeds the 3500ms request timeout, the pool automatically fails over to the next healthy account.

4. **Singapore Edge Region (`sin1`)**
   Configured in `vercel.json` with `sin1` deployment and permissive `GET, OPTIONS` CORS headers for direct BitChord client access.

## Endpoints

### BitChord Protocol Routes

- `GET /manifest.json`: Dynamic runtime addon manifest using the request origin.
- `GET /search?q=...&quality=max`: BitChord track search.
- `GET /stream/[id]?quality=max`: Direct Tidal CDN stream URL (BTS) or `<origin>/dash/[id].mpd` reference (MPEG-DASH).
- `GET /dash/[id].mpd?quality=HI_RES_LOSSLESS`: Stateless MPEG-DASH MPD XML pointing directly to Tidal CDN segments.

### Web UI & Catalog Extension Routes

- `GET /api/public/status`: Sanitized public Tidal account pool health, latency, and pipeline routing status (60s in-memory + CDN `s-maxage=60` cache, zero credentials exposed).
- `GET /api/status`: Operational health summary, runtime manifest URL, and active Tidal account pool count (never exposes secrets).
- `GET /api/search?q=...&type=tracks|albums`: Normalized track and album search.
- `GET /api/download?id=...&quality=LOSSLESS&mode=json|redirect`: Direct CDN download metadata, sanitized filename, or 302 redirect.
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

Edit `.env.local` and supply your Tidal OAuth account credentials (see [Tidal Multi-Account JSON Format](#tidal-multi-account-json-format)).

Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser. The local manifest is served at `http://localhost:3000/manifest.json`.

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

### Optional Distributed Token Cache

To share refreshed OAuth access tokens across serverless instances:

- Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or
- Set `KV_REST_API_URL` and `KV_REST_API_TOKEN`

## Vercel Deployment Guide (`bassnyamendutmendut`)

1. Import this repository into Vercel with project name `bassnyamendutmendut`.
2. Open **Project Settings -> Environment Variables** in the Vercel dashboard.
3. Add `TIDAL_ACCOUNTS` (or `TIDAL_ACCOUNT_1`, `TIDAL_ACCOUNT_2`, ...) for Production, Preview, and Development environments.
4. Optionally add `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or Vercel KV credentials).
5. Deploy. Vercel builds the Next.js App Router application in region `sin1`.
6. Open your deployed URL (`https://<your-domain>`) to verify operational status, copy `<origin>/manifest.json`, and paste it into BitChord.
