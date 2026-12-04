# bassnyamendutmendut (v5.5.0)

A **Private Admin-Only** multi-lane BitChord addon and read-only public health dashboard for Tidal, NetEase Non-VIP, and Internet Archive catalog resolution, multi-account Tidal pool telemetry, zero-proxy direct CDN audio streaming, and direct client-side FLAC download with embedded tags, designed for Vercel deployment.

## Architecture Overview (V5.5.0 Multi-Lane Private Admin-Only)

1. **Single Unified Private BitChord Manifest (Tidal + NetEase Non-VIP + Internet Archive)**
   All three music providers are exposed through **one** private BitChord manifest under `/u/<ADMIN_MANIFEST_KEY>/manifest.json` (`id: "tech.mendut.bassnyamendutmendut"`, `name: "bassnyamendutmendut"`):
   - **Parallel Unified Search (`/u/<ADMIN_MANIFEST_KEY>/search`)**: Queries Tidal, NetEase Non-VIP, and Internet Archive concurrently and tags NetEase (`netease:<id>`) and Internet Archive (`archive:<id>`) track IDs while keeping Tidal IDs unchanged.
   - **Automatic Direct CDN Stream Routing (`/u/<ADMIN_MANIFEST_KEY>/stream/[id]`)**:
     - **Tidal (`<id>`)**: `BitChord -> Tidal Account Pool -> Tidal Direct CDN`
     - **NetEase Non-VIP (`netease:<id>`)**: `BitChord -> NetEase Non-VIP -> NetEase Direct CDN` (uses custom `NETEASE_API_URL` when configured, or built-in direct `music.163.com` client; enforces strict Non-VIP filtering `lossless -> exhigh -> higher -> standard`, skipping `freeTrialInfo != null`, preview-only streams, and unplayable `fee === 1` tracks)
     - **Internet Archive (`archive:<id>`)**: `BitChord -> Internet Archive -> Archive.org Direct CDN` (searches `archive.org/advancedsearch.php`, resolves `archive.org/metadata/<identifier>`, and selects `24bit Flac > Flac > VBR MP3 > MP3 > Ogg Vorbis`)

2. **Read-Only Public Health Dashboard (`/`)**
   The public landing page displays anonymized system health (`Operational` / `Degraded` / `Offline`), overview metrics, dedicated lane health and latency (`healthy` / `degraded` / `offline` for Tidal, NetEase, and Internet Archive), the interactive Multi-Lane Direct Pipeline diagram, and anonymized Tidal account pool telemetry via `GET /api/public/status`. No manifest URLs, `NETEASE_API_URL`, search/player/download controls, or `ADMIN_MANIFEST_KEY` secrets are exposed publicly.

3. **Private Tokenized BitChord Access (`/u/<ADMIN_MANIFEST_KEY>/...`)**
   All BitChord protocol endpoints are guarded by `ADMIN_MANIFEST_KEY` using `crypto.timingSafeEqual`:
   - Root `/manifest.json`, `/search`, `/stream/[id]`, `/dash/[id]`, and any invalid `/u/<wrong-token>/...` request return `403 Forbidden` (`{ "error": "Private addon. Admin access only." }`) with `Cache-Control: no-store`.
   - When `ADMIN_MANIFEST_KEY` is omitted, the backend derives a deterministic 32-character hex key via HMAC-SHA256 from `ADMIN_PASSWORD` (failing closed if neither is configured).

4. **Admin-Only Workspace (`/admin`) & Protected Web APIs (`x-admin-password`)**
   After logging in with `ADMIN_PASSWORD` on `/admin`, the administrator gets access to:
   - **Private BitChord Manifest** (`GET /api/admin/manifest`): Displays the single unified private manifest URL and base URL with one-click copy buttons.
   - **Multi-Lane Catalog Search, Direct CDN Player & Tagged FLAC Downloader**: Switch between `Tidal`, `NetEase Non-VIP`, and `Internet Archive` (`GET /api/search?source=tidal|netease|archive`), play direct CDN streams across all 3 lanes, and download tagged Tidal FLAC/M4A files.
   - **Tidal Account Pool & Vercel Sync**: Parallel account health check, popup `Login dengan Tidal` (`login.tidal.com` device authorization), manual account entry, and Vercel auto-sync & redeploy (`/api/admin/vercel-sync`, including optional `NETEASE_API_URL` sync).

5. **Zero-Proxy Audio Delivery & Singapore Edge Region (`sin1`)**
   Audio bytes never pass through Vercel Serverless Functions. All 3 lanes return direct CDN URLs (or stateless Tidal MPEG-DASH MPD references pointing directly to Tidal CDN segments). Configured in `vercel.json` with `sin1` deployment and `GET, OPTIONS` CORS headers for BitChord client access.

## Endpoints

### Public Read-Only Route

- `GET /api/public/status`: Sanitized public Tidal account pool health, `dedicatedRoutes` (`netease` and `archive` health status and latency), and pipeline routing status (60s in-memory + CDN `s-maxage=60` cache; zero credentials, manifest URLs, or `NETEASE_API_URL` exposed).

### Private BitChord Protocol Routes (`/u/<ADMIN_MANIFEST_KEY>/...`)

- `GET /u/<ADMIN_MANIFEST_KEY>/manifest.json`
- `GET /u/<ADMIN_MANIFEST_KEY>/search?q=...&quality=max` (parallel search across Tidal, NetEase Non-VIP, and Internet Archive)
- `GET /u/<ADMIN_MANIFEST_KEY>/stream/[id]?quality=max` (routes Tidal `<id>`, `netease:<id>`, and `archive:<id>` to each direct CDN)
- `GET /u/<ADMIN_MANIFEST_KEY>/dash/[id].mpd?quality=HI_RES_LOSSLESS` (Tidal MPEG-DASH)

### Locked Root Routes (Always `403 Forbidden`)

- `GET /manifest.json`, `GET /search`, `GET /stream/[id]`, `GET /dash/[id]` -> `403 Forbidden` (`{ "error": "Private addon. Admin access only." }`).

### Admin-Protected Web APIs (Require `x-admin-password` Header)

- `GET /api/admin/manifest`: Returns `manifestKey`, `baseUrl`, `manifestUrl`, `searchUrl`, `streamBaseUrl`, and `keySource`.
- `POST /api/admin/tidal-auth/health`: Parallel Tidal account OAuth & API health probe.
- `POST /api/admin/tidal-auth/device`: Tidal device login flow (`start` / `poll`).
- `POST /api/admin/vercel-sync`: Sync `TIDAL_ACCOUNTS` and/or optional `NETEASE_API_URL` to Vercel Environment Variables and trigger redeploy.
- `GET /api/status`: Admin operational summary and tokenized manifest URL.
- `GET /api/search?q=...&source=tidal|netease|archive&type=tracks|albums`: Normalized multi-lane search.
- `GET /api/download?id=...&quality=LOSSLESS&mode=json|redirect`: Direct Tidal CDN download metadata or 302 redirect.
- `GET /api/track/[id]?source=tidal|netease|archive`, `GET /api/album/[id]`, `GET /api/artist/[id]`, `GET /api/playlist/[id]`: Normalized catalog metadata endpoints.

## Local Setup

### Prerequisites

- Node.js 20+
- npm
- At least one set of Tidal OAuth credentials (`clientId`, `clientSecret`, `refreshToken`) for the Primary Tidal lane (NetEase Non-VIP and Internet Archive work out of the box without credentials).

### Installation

```bash
npm install
cp .env.example .env.local
```

Edit `.env.local` and set:

- `TIDAL_ACCOUNTS` (or `TIDAL_ACCOUNT_1`, `TIDAL_ACCOUNT_2`, ...)
- `ADMIN_PASSWORD`
- `ADMIN_MANIFEST_KEY` (recommended explicit secret token for `/u/<ADMIN_MANIFEST_KEY>/...`)
- `NETEASE_API_URL` (optional custom `NeteaseCloudMusicApi` base URL; omit to use the built-in direct NetEase client)

Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000` for the public read-only health dashboard, and `http://localhost:3000/admin` to authenticate and copy your private unified BitChord Manifest URL.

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
4. Optionally add `NETEASE_API_URL` (or sync it later from `/admin`), `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or Vercel KV), and `VERCEL_TOKEN` / `VERCEL_PROJECT_ID` for automatic syncing.
5. Deploy. Vercel builds the Next.js App Router application in region `sin1`.
6. Open `https://<your-domain>` to verify the multi-source public health dashboard, then log in at `https://<your-domain>/admin` to copy your unified manifest URL into BitChord:
   - `<origin>/u/<ADMIN_MANIFEST_KEY>/manifest.json`
