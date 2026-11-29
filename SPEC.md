# BitChord Tidal Addon Specification (`bassnyamendutmendut`)

> **Status:** Authoritative technical specification derived from:
> 1. **Official BitChord Addon Docs:** `https://bitchord.kushagrasingh.in/docs` and `https://bitchord.kushagrasingh.in/addon-auth/bitchord-addon-auth-for-ai.md`
> 2. **Official BitChord Android Source:** `kushagrasinghx/BitChord` (`AddonModels.kt`, `AddonClient.kt`, `AddonSource.kt`, `ModuleSource.kt`, `StreamContainer.kt`)
> 3. **Live Reference Addon:** `https://bitchord.confih.tech` and its source repository `confnameless/confih-addon` (`app/main.py`, `app/models.py`, `app/quality.py`, `app/tidal.py`, `app/pool.py`)
> 4. **Project Requirements (`bassnyamendutmendut`):** Zero-proxy Tidal serverless deployment on Vercel (`sin1`) with multi-account pool, runtime dynamic origin, Web UI, and direct download support.

---

## 1. Source Verification Matrix

| Fact Category | Verification Source | Notes |
|---|---|---|
| Core BitChord addon routes (`/manifest.json`, `/search`, `/stream/{id}`) | Official Docs + `AddonClient.kt` + live `bitchord.confih.tech` | BitChord Android **only** calls these 3 routes. |
| Live manifest JSON, `401` `bitchordAuth` challenge, `404` on `/album`, `/artist`, `/playlist` | Live `curl` probes against `https://bitchord.confih.tech` | `/album/123`, `/artist/123`, `/playlist/123` all returned `404 Not Found`. |
| BitChord URL validation (`http://`/`https://` only), codec/transport normalization | `AddonModels.kt`, `AddonSource.kt`, `ModuleSource.kt`, `StreamContainer.kt` | `data:` URIs and relative URLs are rejected as malformed. |
| BitChord Addon Auth (Ed25519 JWT + ECDSA P-256 hardware proof) | `bitchord-addon-auth.mjs` + `bitchord-addon-auth-for-ai.md` | Optional; if enforced, browsers, `curl`, and BitChord Desktop/Web receive `401`. |
| Tidal v1 API endpoints, OAuth2 refresh, BTS vs MPEG-DASH parsing | `confnameless/confih-addon` (`app/tidal.py`, `app/pool.py`) | Zero-proxy architecture: direct CDN URLs or stateless MPD XML. |
| Extended Web UI / catalog routes (`/api/status`, `/api/search`, `/api/download`, `/api/album`, `/api/artist`, `/api/playlist`) | **Project Extension** (not part of BitChord client protocol) | Designed for the `bassnyamendutmendut` Web UI and REST consumers. |

---

## 2. Dynamic Origin & URL Requirements

BitChord Android validates every media and artwork URL using OkHttp `String.toHttpUrlOrNull()` (`ModuleSource.malformed()` in `ModuleSource.kt`):
1. **Absolute `http://` or `https://` URLs are mandatory.** Relative paths (e.g. `/dash/123.mpd`) and `data:` URIs (e.g. `data:application/dash+xml;base64,...`) are **rejected before playback**.
2. **Production requirement:** All media and artwork URLs returned to BitChord must use `https://` (loopback `http://localhost` / `http://127.0.0.1` is only allowed for local development).
3. **Never hardcode domain names.** Compute `baseUrl` dynamically per request (`getBaseUrl(req)`):
   - Read first comma-separated value from `x-forwarded-proto` (default `"https"` when present on Vercel, else `"http"`).
   - Read first comma-separated value from `x-forwarded-host`, falling back to `host` header, then `process.env.VERCEL_URL` (prefixed with `https://`), then `http://localhost:3000`.
   - Validate hostname characters and strip trailing slashes.
4. **Path Prefix Handling:** BitChord's `AddonClient.normalizeBase(raw)` strips trailing `/` and any trailing `*.json` filename (such as `/manifest.json`) from whatever URL the user pastes, then appends `/manifest.json`, `/search`, and `/stream/{id}` to that base.

---

## 3. `manifest.json` Schema

**Endpoint:** `GET /manifest.json` (also support `HEAD` and `OPTIONS`)
**Auth:** Must **always** remain public (never require `X-BitChord-*` headers).

### 3.1 Live Reference Observed (`https://bitchord.confih.tech/manifest.json`)

```json
{
  "id": "app.bitchord.confih",
  "name": "Confih Hi-Res",
  "version": "2.6.1",
  "resources": ["search", "stream"],
  "allowDownloads": 1,
  "checkValidLossless": 1,
  "bitchordAuth": true,
  "settings": [
    {
      "key": "quality",
      "type": "select",
      "label": "Audio quality",
      "default": "max",
      "options": [
        { "value": "max", "label": "Hi-Res & Dolby Atmos (24-bit / 192 kHz FLAC)" },
        { "value": "lossless", "label": "CD Lossless (16-bit / 44.1 kHz FLAC)" },
        { "value": "high", "label": "High Fidelity (320 kbps AAC / MP3)" },
        { "value": "low", "label": "Data Saver (96–128 kbps)" }
      ]
    }
  ]
}
```

### 3.2 Field Specification (`AddonManifest` in `AddonModels.kt`)

| Field | Type | Requirement | Behavior in BitChord |
|---|---|---|---|
| `id` | `string` | **Required** | Stable, unique non-empty reverse-DNS identifier (e.g. `"tech.mendut.bassnyamendutmendut"`). Blank `id` is rejected. |
| `name` | `string` | Recommended | Human-readable display name shown in **Settings -> Sources** (e.g. `"bassnyamendutmendut"`). |
| `version` | `string` | Recommended | Semver string displayed in source health info (e.g. `"1.0.0"`). |
| `resources` | `string[]` | Recommended | Must include `"search"` (and `"stream"` unless rows embed `streamURL`). `["search", "stream"]` is standard. |
| `allowDownloads` | `0 \| 1 \| boolean \| string` | Optional (default `1`) | `1`/`true`: downloads allowed. `0`/`false`: BitChord skips this addon for offline downloads (shows "Streaming only"). |
| `checkValidLossless` | `0 \| 1 \| boolean \| string` | Optional (default `0`) | `1`/`true`: Android BitChord only contacts the addon when a lossless-capable output is active (wired 3.5mm/USB/HDMI/Line/LDAC/LHDC/aptX Lossless). `0`/`false`: works on all outputs including phone speakers and AAC/SBC Bluetooth. **Recommended `0` for general usability unless lossless-only gating is explicitly desired.** |
| `bitchordAuth` | `boolean \| 0 \| 1 \| string` | Optional (recommended by BitChord 1.9.1+) | See Section 3.3 below. |
| `settings` | `AddonSetting[]` | Optional | BitChord only renders a UI picker for `key: "quality"` when `options.length >= 2`. All other settings silently send their scalar `default` as query params. |

### 3.3 Important Notes on `icons`, `prefixes`, `endpoints`, and `bitchordAuth`

- **`icons` / `endpoints` / `prefix`:** Verified in `AddonModels.kt` and official docs: BitChord's official parser (`ignoreUnknownKeys = true`) does **not** define or read `icons`, `endpoints`, or `idPrefixes`/`prefix` fields in `manifest.json`. Extra fields (e.g. `description`, `icon`) are harmlessly ignored by BitChord if added for Web UI or tooling.
- **Quality `options` ordering rule:** When a listener has not explicitly picked a quality option, BitChord sends `options[0].value` — it **ignores `default`** for the top tier. Therefore, **list the best option first** (`"max"` -> `"lossless"` -> `"high"` -> `"low"`).
- **Non-lossless tier matching:** For metered/capped downloads (`HIGH` or `LOW`), BitChord matches `options[].value` case-insensitively by keyword (`"high"`, `"320"`, `"normal"`, `"standard"` for `HIGH`; `"low"`, `"96"`, `"128"`, `"min"` for `LOW`). Naming values `"max"`, `"lossless"`, `"high"`, `"low"` ensures exact matching.
- **`bitchordAuth` trade-off:**
  - If `"bitchordAuth": true` is set **and enforced**, every request to `/search` and `/stream/[id]` must carry valid `X-BitChord-Token` (Ed25519 JWT from `https://bitchord-auth.kushagrasingh.in/.well-known/jwks.json`) and `X-BitChord-Proof` (ECDSA P-256 hardware signature bound to the hostname). Requests from browsers, `curl`, scripts, rooted phones, and BitChord Desktop/Web receive `401`.
  - If `bitchordAuth` is omitted or `false`, BitChord Android still searches, streams, and downloads normally (showing a non-blocking "Outdated addon" subtitle in Sources), AND browsers / Web UI / `curl` / BitChord Desktop work freely.
  - **Recommendation for `bassnyamendutmendut`:** Make enforcement opt-in via environment variable (e.g. `BITCHORD_AUTH_ENFORCE=true`, default `false`) so `/search` and `/stream/[id]` work out of the box for both BitChord and direct HTTP testing, while `/api/*` Web UI routes remain accessible to the browser UI. (Never set `"bitchordAuth": true` without enforcing it, or keep `bitchordAuth: false` when enforcement is off.)

---

## 4. API Routes & Wire Contracts

### 4.1 BitChord Official Protocol Routes

#### A. `GET /manifest.json` (`HEAD`, `OPTIONS`)
- **Query/Path params:** None.
- **Response (`200 OK`, `Content-Type: application/json`):** Manifest JSON object (Section 3).
- **Cache-Control:** `public, s-maxage=300, stale-while-revalidate=3600` + `Vary: Host, X-Forwarded-Host` (BitChord client caches manifests for 10 minutes; live reference uses `public, max-age=600`).

#### B. `GET /search` (`HEAD`, `OPTIONS`)
- **Query Parameters:**
  - `q` (`string`, required for results): Search query string. If empty/whitespace, return `200 { "tracks": [] }`.
  - `quality` (`string`, optional): Manifest option value (`"max"`, `"lossless"`, `"high"`, `"low"`) or native BitChord tier (`"LOSSLESS"`, `"HIGH"`, `"LOW"`). Defaults to `"max"`.
  - `title` (`string`, optional): Target recording title (sent by BitChord 1.10+ to improve ranking).
  - `artist` (`string`, optional): Target artist name (sent by BitChord 1.10+ to improve ranking).
  - `atmos` (`string`, optional): `"auto"` when device supports Dolby Atmos and listener enabled it.
  - `limit` (`integer`, optional, project extension): Clamp to `[1, 50]`, default `25`. (BitChord does not send `limit`.)
- **`HEAD /search`:** Must return `200 OK` with `Content-Type: application/json` and empty body **without** calling Tidal upstream.
- **Response (`200 OK`, `Content-Type: application/json`):**
  ```json
  {
    "tracks": [
      {
        "id": "251380837",
        "title": "Midnight Signal",
        "artist": "Example Artist",
        "album": "Night Drive",
        "duration": 242,
        "artworkURL": "https://resources.tidal.com/images/9a56f482/e9cf/46c3/bb21/82710e7854d4/640x640.jpg",
        "albumArtworkURL": "https://resources.tidal.com/images/9a56f482/e9cf/46c3/bb21/82710e7854d4/1280x1280.jpg",
        "format": "flac",
        "audioQuality": "HI_RES_LOSSLESS",
        "audioMode": "STEREO",
        "audioModes": ["STEREO"],
        "atmos": false,
        "isrc": "USUM72200001"
      }
    ]
  }
  ```
- **BitChord Track Row Requirements (`AddonTrack`):**
  - `id` and `title` **must** both be non-empty; BitChord discards any row missing either.
  - `id` may be raw Tidal numeric ID (e.g. `"251380837"`) or prefixed (e.g. `"tidal:251380837"`). Both must be accepted cleanly by `/stream/[id]`.
  - `duration`: Integer or float in **seconds** (not ms).
  - `artworkURL` / `albumArtworkURL`: Absolute `https://` URLs.
  - **Dolby Atmos rows:** Tidal lists Atmos mixes as separate tracks with `audioQuality: "LOW"` and `audioModes: ["DOLBY_ATMOS"]`. Always set `"atmos": true`, `"audioMode": "DOLBY_ATMOS"`, `"audioModes": ["DOLBY_ATMOS"]`, and `"audioQuality": "DOLBY_ATMOS"` (or preserve `"DOLBY_ATMOS"` in `audioModes`) so BitChord ranks the Atmos mix correctly rather than treating it as `LOW`.
  - **Title/Artist Ranking:** If `title` and/or `artist` params are provided, re-rank exact matches ahead of live/remix/instrumental variants while keeping all rows in `tracks`.
- **Cache-Control:** `public, s-maxage=3600, stale-while-revalidate=86400`.

#### C. `GET /stream/[id]` (`HEAD`, `OPTIONS`)
- **Path Parameter:** `id` — URL-encoded track ID (accept numeric `"251380837"` or `"tidal:251380837"`, stripping `"tidal:"` prefix). Reject invalid/non-numeric IDs with `404`.
- **Query Parameters:**
  - `quality` (`string`, optional): `"max"`, `"hires"`, `"lossless"`, `"high"`, `"low"`, `"LOSSLESS"`, `"HIGH"`, `"LOW"`. Default `"max"`.
  - `atmos` (`string`, optional):
    - `"auto"` or absent: Prefer Dolby Atmos if available, otherwise fall back to stereo.
    - `"0"` / `"false"` / `"off"` / `"never"` / `"stereo"`: **Stereo only** — must NOT return Atmos.
    - `"1"` / `"true"`: **Strict Atmos** — return `404` if no Atmos mix exists.
- **`HEAD /stream/[id]`:** Return `200 OK` with `Content-Type: application/json` and empty body without hitting Tidal.
- **Response (`200 OK`, `Content-Type: application/json`):**
  ```json
  {
    "url": "https://sp-ad-cf.audio.tidal.com/...",
    "format": "flac",
    "quality": "Lossless · 16-bit / 44.1 kHz",
    "codec": "flac",
    "container": "flac",
    "manifest": "none",
    "encrypted": false,
    "sampleRate": 44100,
    "bitDepth": 16,
    "bitrate": null,
    "isAtmos": false,
    "audioMode": "STEREO",
    "expiresAt": "2026-11-29T06:20:00.000Z"
  }
  ```
- **Stream Response Field Rules (`AddonStream` in `AddonModels.kt`):**
  - `url` (Required): Absolute `https://` URL (direct Tidal CDN URL for BTS/single-BaseURL DASH, or `<origin>/dash/<id>.mpd?quality=...` for segmented DASH).
  - `codec` (Recommended): `"flac"`, `"aac"`, `"mp3"`, `"eac3-joc"` / `"eac3"`, `"ac4"`.
  - `container` (Recommended): `"flac"`, `"m4a"`, `"mp4"`, `"mp3"`.
  - `manifest` (Recommended): `"none"` for direct audio files, `"dash"` for MPEG-DASH MPD URLs, `"hls"` for HLS. **Critical:** Extensionless DASH URLs fail in BitChord unless `manifest: "dash"` is set.
  - `encrypted` (Recommended): Must be `false`. Any truthy/string DRM value is rejected by BitChord.
  - `sampleRate` (Optional): Integer Hz (`44100`, `48000`, `96000`, `192000`).
  - `bitDepth` (Optional): Integer (`16` or `24`).
  - `bitrate` (Optional): Integer bps (`320000`, `768000`) or `null`/`undefined` for FLAC.
  - `expiresAt` (Optional): ISO-8601 UTC timestamp (`Z`) indicating URL expiry (Tidal CDN URLs typically live ~1 hour; BitChord caches stream answers for 5 minutes).
  - `error` (Optional): Diagnostic string when returning an error/miss.
- **Cache-Control:** `no-store` (recommended so expired signed Tidal CDN URLs are never served from edge cache; or `public, s-maxage=180` max).

#### D. `GET /dash/[id].mpd` (or `/api/dash/[id]`) (`HEAD`, `OPTIONS`)
*(Observed pattern in `confnameless/confih-addon`; adapted for stateless Vercel serverless)*
- **Purpose:** When Tidal returns `application/dash+xml` with `<SegmentTemplate>` (segmented `HI_RES_LOSSLESS` 24-bit/96–192 kHz FLAC or `DOLBY_ATMOS` E-AC-3 JOC), `/stream/[id]` returns:
  - `url`: `${baseUrl}/dash/${encodeURIComponent(id)}.mpd?quality=${encodeURIComponent(tier)}` (plus `&atmos=...` if applicable)
  - `manifest`: `"dash"`
- **Serverless Stateless Behavior:** Because Vercel serverless invocations do not share process memory reliably across lambdas, `/dash/[id].mpd` should fetch/decode the Tidal `playbackinfopostpaywall` MPD XML on demand (using the same Tidal pool & optional Redis/short cache) and return the raw MPD XML directly.
- **Response (`200 OK`):**
  - `Content-Type: application/dash+xml`
  - `Cache-Control: no-store` (or `private, max-age=180`)
  - Body: Decoded Tidal MPD XML (~2 KB). Segment `<BaseURL>`/`<SegmentTemplate>` URLs inside the XML point directly to Tidal's CDN (`https://...`), so **0 audio bytes** pass through Vercel.

---

### 4.2 Project Extension Routes (`bassnyamendutmendut` Web UI & Direct Download)

> **Note:** These routes are **project extensions** for the `bassnyamendutmendut` Web UI and REST clients. They are **not** part of the BitChord Android client protocol.

#### E. `GET /api/status` (`OPTIONS`)
- **Purpose:** Safe operational health & Tidal pool summary for the Web UI (never exposes secrets, tokens, client secrets, or user IDs).
- **Response (`200 OK`, `Cache-Control: no-store`):**
  ```json
  {
    "status": "operational",
    "addon": {
      "id": "tech.mendut.bassnyamendutmendut",
      "name": "bassnyamendutmendut",
      "version": "1.0.0"
    },
    "origin": "https://bassnyamendutmendut.vercel.app",
    "manifestUrl": "https://bassnyamendutmendut.vercel.app/manifest.json",
    "accounts": {
      "configured": 2,
      "healthy": 2,
      "inCooldown": 0
    },
    "cacheBackend": "memory"
  }
  ```
  *(If `configured === 0`, `status` is `"unconfigured"` or `"degraded"`.)*

#### F. `GET /api/search` (`OPTIONS`)
- **Query Parameters:** `q` (required), `quality` (`HIGH` | `LOSSLESS` | `HI_RES_LOSSLESS` | `max` | `lossless` | `high` | `low`), `type` (optional: `"tracks"` | `"albums"`, default `"tracks"`), `limit` (optional, default `20`, max `50`).
- **Response (`200 OK`, `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`):**
  Returns `{ "tracks": NormalizedTrack[], "albums"?: NormalizedAlbum[] }` using the full normalized metadata schema (Section 5).

#### G. `GET /api/download` (`OPTIONS`)
- **Query Parameters:**
  - `id` (`string`, required): Tidal track ID (numeric or `tidal:<id>`).
  - `quality` (`string`, optional): `LOW` | `HIGH` | `LOSSLESS` | `HI_RES_LOSSLESS` (default `LOSSLESS`).
  - `mode` (`string`, optional): `"json"` (default) or `"redirect"`.
- **Behavior:**
  - Fetches track metadata (`GET tracks/{id}`) + stream resolution (`GET tracks/{id}/playbackinfopostpaywall`) from the Tidal pool.
  - Builds sanitized filename: `<Primary Artist> - <Title>.<ext>` (strip filesystem-unsafe characters `\/:*?"<>|`, collapse whitespace; `.flac` for FLAC, `.m4a` for AAC/Atmos MP4).
  - **If `mode=json`:** Returns `200 OK` with `{ track: NormalizedTrack, stream: AddonStream, filename, directUrl, isDash }` and `Cache-Control: no-store`.
  - **If `mode=redirect`:**
    - If resolved stream is BTS / single direct CDN URL (`manifest === "none"`): returns `302 Found` with `Location: <directCdnUrl>` and `Cache-Control: no-store`.
    - If resolved stream is segmented MPEG-DASH (`manifest === "dash"`, e.g. `HI_RES_LOSSLESS` where Tidal only returns an MPD): either fall back to `LOSSLESS` BTS direct `.flac` URL when `redirect` is requested, or return `422` / JSON describing the MPD manifest URL (never proxy/concatenate audio bytes on Vercel).

#### H. Optional Catalogue Metadata Routes (Project Extensions)
If exposed for Web UI / deep metadata inspection, map directly from Tidal API v1 (`https://api.tidal.com/v1`):
- `GET /api/track/[id]` -> Tidal `GET /tracks/{id}`
- `GET /api/album/[id]` -> Tidal `GET /albums/{id}` + `GET /albums/{id}/tracks`
- `GET /api/artist/[id]` -> Tidal `GET /artists/{id}` + `GET /artists/{id}/toptracks` + `GET /artists/{id}/albums`
- `GET /api/playlist/[id]` -> Tidal `GET /playlists/{uuid}` + `GET /playlists/{uuid}/tracks`

---

### 4.3 HTTP Status Codes & Error JSON Format

All error responses return `Content-Type: application/json` and `Cache-Control: no-store`:

```json
{
  "error": "not_found",
  "code": "not_found",
  "message": "Track not found on Tidal"
}
```

| Status | `code` | Meaning & Client Behavior |
|---|---|---|
| `200` | — | Success. |
| `302` | — | Redirect to direct CDN URL (`/api/download?mode=redirect` only; **never** redirect `/search` or `/stream` away from origin with BitChord auth headers). |
| `400` | `invalid_request` / `invalid_query` | Missing or invalid query parameters (e.g. missing `id` on `/api/download`). |
| `401` | `missing` / `expired` / `invalid_token` / `invalid_proof` / `stale_proof` | BitChord Addon Auth refusal (only when `bitchordAuth` enforcement is enabled). **Must** include `WWW-Authenticate: BitChord realm="bitchord-addons", error="<code>", error_description="<message>"`. |
| `404` | `not_found` | Track/album/MPD not found or unavailable in account region (`subStatus` `4005` / `4034`). BitChord treats `404` on `/stream/{id}` as a clean miss and falls back to the next source. |
| `405` | `method_not_allowed` | Unsupported HTTP method. |
| `429` | `rate_limited` | Upstream or addon rate limit reached. **Must** include `Retry-After: <seconds>` header; BitChord honors `Retry-After` and backs off without dropping the source. |
| `500` | `internal_error` | Unhandled server error. |
| `502` / `503` | `tidal_unavailable` / `tidal_auth` / `unavailable` | Upstream Tidal failure, all accounts exhausted/in cooldown, or no accounts configured. |

---

## 5. Normalized Metadata Schemas (Tidal v1 -> Addon & Web UI)

### 5.1 Tidal CDN Artwork URL Derivation (Verified)
Given a Tidal UUID string (e.g. `album.cover`, `artist.picture`, `playlist.squareImage` / `playlist.image`), e.g. `"9a56f482-e9cf-46c3-bb21-82710e7854d4"`:
1. Replace all `-` with `/`: `9a56f482/e9cf/46c3/bb21/82710e7854d4`
2. Construct CDN URLs:
   - `640x640`: `https://resources.tidal.com/images/<path>/640x640.jpg`
   - `1280x1280`: `https://resources.tidal.com/images/<path>/1280x1280.jpg`
   - *(Other standard Tidal sizes: `80x80.jpg`, `160x160.jpg`, `320x320.jpg`.)*
   - Note: Tidal artist pictures may also use `750x750.jpg` or `480x480.jpg` depending on aspect ratio; `640x640.jpg` and `1280x1280.jpg` apply to square album/playlist covers (inferred for artist if `picture` is square, otherwise fallback safely).

### 5.2 Track Metadata (`NormalizedTrack`)
Mapped from Tidal `GET /v1/search/tracks` (`items[]`) or `GET /v1/tracks/{id}`:

```typescript
export interface CoverArt {
  sm?: string;   // 320x320.jpg
  md: string;    // 640x640.jpg
  lg: string;    // 1280x1280.jpg
}

export interface AudioQualityInfo {
  tier: "LOW" | "HIGH" | "LOSSLESS" | "HI_RES_LOSSLESS" | "DOLBY_ATMOS";
  bitDepth: number | null;     // 16 or 24
  sampleRate: number | null;   // Hz: 44100, 48000, 96000, 192000
  codec: string;               // "flac" | "aac" | "eac3" | "ac4"
  label: string;               // e.g. "Hi-Res · 24-bit / 192 kHz"
}

export interface NormalizedTrack {
  id: string;                  // Tidal track ID as string, e.g. "251380837"
  title: string;               // Tidal title (+ "(version)" if item.version is non-empty and not in title)
  artist: string;              // Comma-joined primary/featured artists for BitChord compatibility
  artists: string[];           // Array of artist names from item.artists[].name
  album: string;               // item.album.title
  albumId?: string;            // String(item.album.id)
  albumArtist?: string;        // Primary album artist name (from item.artist.name or album.artist.name)
  trackNumber: number | null;  // item.trackNumber
  discNumber: number | null;   // item.volumeNumber
  releaseDate: string | null;  // ISO date from item.streamStartDate or album.releaseDate (e.g. "2022-10-21")
  year: number | null;         // Parsed 4-digit year from releaseDate
  duration: number | null;     // Seconds (integer/float)
  isrc: string | null;         // item.isrc
  explicit: boolean;           // Boolean(item.explicit)
  audioQuality: AudioQualityInfo;
  audioModes: string[];        // e.g. ["STEREO"] or ["DOLBY_ATMOS"]
  coverArt: CoverArt | null;   // Derived from item.album.cover
  // BitChord compatibility aliases (used on /search):
  artworkURL?: string | null;       // coverArt?.md
  albumArtworkURL?: string | null;  // coverArt?.lg
  format?: string;                  // "flac" | "m4a" | "eac3"
}
```

### 5.3 Album, Artist, Playlist Metadata (Project Extensions)

Mapped from Tidal API v1 (with standard Tidal v1 field names; unverified fields outside `confih_tidal.py` are marked as standard Tidal v1 API conventions):

- **Album (`NormalizedAlbum` from `GET /v1/albums/{id}`):**
  - `id`: `string` (`String(album.id)`)
  - `title`: `string` (`album.title`)
  - `artists`: `string[]` (`album.artists[].name`)
  - `albumArtist`: `string` (`album.artist?.name || artists[0]`)
  - `releaseDate`: `string | null` (`album.releaseDate`)
  - `year`: `number | null`
  - `numberOfTracks`: `number | null` (`album.numberOfTracks`)
  - `numberOfVolumes`: `number | null` (`album.numberOfVolumes`)
  - `duration`: `number | null` (`album.duration` in seconds)
  - `explicit`: `boolean` (`Boolean(album.explicit)`)
  - `upc`: `string | null` (`album.upc`, standard Tidal v1)
  - `copyright`: `string | null` (`album.copyright`, standard Tidal v1)
  - `audioQuality`: `string` (`album.audioQuality` / `mediaMetadata.tags`)
  - `audioModes`: `string[]` (`album.audioModes`)
  - `coverArt`: `CoverArt | null` (from `album.cover`)
  - `tracks`: `NormalizedTrack[]` (when fetched with `/albums/{id}/tracks`)

- **Artist (`NormalizedArtist` from `GET /v1/artists/{id}`):**
  - `id`: `string` (`String(artist.id)`)
  - `name`: `string` (`artist.name`)
  - `picture`: `CoverArt | null` (from `artist.picture` UUID; note Tidal artist images commonly use `750x750.jpg` or `320x320.jpg` / `480x480.jpg`)
  - `popularity`: `number | null` (`artist.popularity`, standard Tidal v1)
  - `artistTypes`: `string[]` (`artist.artistTypes`, standard Tidal v1)

- **Playlist (`NormalizedPlaylist` from `GET /v1/playlists/{uuid}`):**
  - `id`: `string` (`playlist.uuid`)
  - `title`: `string` (`playlist.title`)
  - `description`: `string | null` (`playlist.description`)
  - `creator`: `string | null` (`playlist.creator?.name`, standard Tidal v1)
  - `numberOfTracks`: `number | null` (`playlist.numberOfTracks`)
  - `duration`: `number | null` (`playlist.duration` in seconds)
  - `lastUpdated`: `string | null` (`playlist.lastUpdated`)
  - `coverArt`: `CoverArt | null` (from `playlist.squareImage || playlist.image`)
  - `tracks`: `NormalizedTrack[]` (when fetched with `/playlists/{uuid}/tracks`)

---

## 6. Audio Quality Tiers & Zero-Proxy Stream Resolution (BTS vs MPEG-DASH)

### 6.1 Tidal Upstream Playback Endpoints
Try in order (passing `countryCode` from the account):
1. `GET https://api.tidal.com/v1/tracks/{id}/playbackinfopostpaywall`
2. `GET https://api.tidal.com/v1/tracks/{id}/playbackinfo`

Query parameters:
- `playbackmode=STREAM`
- `assetpresentation=FULL`
- `audioquality=<TIDAL_TIER>`
- `countryCode=<CC>`
- When resolving Dolby Atmos: `audioMode=DOLBY_ATMOS`

### 6.2 Quality Tier Mapping & Fallback Plans (`TIDAL_QUALITY_PLANS`)

| Requested `quality` | Tidal `audioquality` Fallback Order | Expected Codec / Bit Depth / Sample Rate |
|---|---|---|
| `max` / `hires` / `HI_RES_LOSSLESS` | `["HI_RES_LOSSLESS", "LOSSLESS", "HIGH"]` | FLAC 24-bit / up to 192 kHz (MPEG-DASH), fallback 16-bit / 44.1 kHz FLAC (BTS) |
| `lossless` / `LOSSLESS` | `["LOSSLESS", "HIGH"]` | FLAC 16-bit / 44.1 kHz (BTS) |
| `high` / `HIGH` | `["HIGH", "LOW"]` | AAC 320 kbps (`mp4a.40.2`, `.m4a` BTS) |
| `low` / `LOW` | `["LOW"]` | AAC 96 kbps (`mp4a.40.5`, `.m4a` BTS) |
| `atmos` (`audioMode=DOLBY_ATMOS`) | `["LOSSLESS", "HIGH", "LOW", "HI_RES_LOSSLESS"]` | E-AC-3 JOC (`eac3`, 768 kbps, 48 kHz) or AC-4 (`ac4`, 448 kbps) |

*(Note: Tidal `hires_streamable` on a track is indicated by `"HIRES_LOSSLESS"` or `"HI_RES_LOSSLESS"` in `item.mediaMetadata.tags` or `item.audioQuality` in `["HI_RES_LOSSLESS", "HI_RES"]`.)*

### 6.3 Decoding `manifest` + `manifestMimeType` (Zero-Proxy)

Tidal's playback response contains:
- `manifest`: Base64-encoded string
- `manifestMimeType`: `"application/vnd.tidal.bts"` or `"application/dash+xml"`
- `audioQuality`, `audioMode`, `bitDepth`, `sampleRate`

#### Case 1: BTS (`manifestMimeType === "application/vnd.tidal.bts"`)
Used for `LOW`, `HIGH`, `LOSSLESS` (16-bit/44.1 kHz FLAC), and some Dolby Atmos streams:
1. Base64-decode `manifest` -> UTF-8 JSON:
   ```json
   {
     "mimeType": "audio/flac",
     "codecs": "flac",
     "encryptionType": "NONE",
     "urls": ["https://sp-ad-cf.audio.tidal.com/..."]
   }
   ```
2. Verify `encryptionType === "NONE"` (if encrypted, reject/failover).
3. Extract `urls[0]` — this is a signed, direct Tidal CDN URL.
4. Return `AddonStream` with:
   - `url: urls[0]`
   - `manifest: "none"`
   - `encrypted: false`
   - `codec` / `container`: `"flac"`/`"flac"` for FLAC, `"aac"`/`"m4a"` for AAC, `"eac3-joc"` (or `"eac3"`)/`"m4a"` for E-AC-3, `"ac4"`/`"m4a"` for AC-4.
5. **Zero-proxy guarantee:** BitChord and the Web UI `<audio>` / download fetch directly from `urls[0]` on Tidal's CDN.

#### Case 2: MPEG-DASH (`manifestMimeType === "application/dash+xml"` or decoded starts with `<`)
Used primarily for `HI_RES_LOSSLESS` (24-bit / 48–192 kHz FLAC in fragmented MP4) and DASH Dolby Atmos:
1. Base64-decode `manifest` -> MPD XML string (~2 KB).
2. Inspect XML elements:
   - `<Representation audioSamplingRate="..." codecs="...">` -> extract `sampleRate` and `codecs` (`flac`, `eac3`/`ec-3`, `ac-4`, `mp4a`).
   - Check `<SegmentTemplate>` and `<BaseURL>`:
   - **Subcase 2a (Single-file MPD — no `<SegmentTemplate>` and exactly 1 `http(s)://` `<BaseURL>`):**
     Return `url: directBaseUrl`, `manifest: "none"`, `encrypted: false`.
   - **Subcase 2b (Segmented MPD — `<SegmentTemplate>` present):**
     - **Do NOT** return `data:application/dash+xml;base64,...` (rejected by BitChord's `toHttpUrlOrNull()`).
     - **Do NOT** fetch or concatenate audio segments on Vercel.
     - Return `url: "${baseUrl}/dash/${encodeURIComponent(id)}.mpd?quality=${tier}"`, `manifest: "dash"`, `encrypted: false`, `codec: "flac"` (or `"eac3"`), `container: "flac"` (or `"m4a"`), `bitDepth`, `sampleRate`.
     - When BitChord's `DashMediaSource` (or Web UI DASH player such as `dash.js` / `shaka-player`) fetches `/dash/[id].mpd`, the server returns the tiny MPD XML (`Content-Type: application/dash+xml`), and the client fetches audio initialization + media segments directly from Tidal's CDN URLs inside the MPD.
     - For **Web UI single-file Download** when `HI_RES_LOSSLESS` returns segmented DASH, the client/download flow should either offer `LOSSLESS` (single-file BTS `.flac` direct CDN download) or clearly indicate DASH-segmented playback/export rather than proxying audio through Vercel.

---

## 7. Multi-Account Tidal Pool & OAuth2 Refresh

1. **OAuth2 Token Refresh (`POST https://auth.tidal.com/v1/oauth2/token`):**
   - Form-urlencoded body: `grant_type=refresh_token`, `refresh_token`, `client_id`, `client_secret`.
   - Response provides `access_token`, `expires_in` (seconds, typically `86400`), optional rotated `refresh_token`, and `user: { userId, countryCode }`.
   - Refresh proactively when `Date.now() >= expiresAt - 120_000` (120-second buffer), and reactively on `401` (unless `subStatus` is `4005` / `4034`, which indicates track-level unavailability, not invalid credentials).
2. **Account Failover:**
   - Rotate accounts round-robin.
   - Fail over to next healthy account on `429` (put account in cooldown for `Retry-After` seconds), `401`/`403` (auth/geo-block), `5xx`, or `AbortController` timeout (`3500ms` per attempt).

---

## 8. CORS & Cache-Control Headers

### 8.1 Reference vs `bassnyamendutmendut` CORS
- **Observed on `bitchord.confih.tech`:** Sends `Cross-Origin-Resource-Policy: same-origin`, no `Access-Control-Allow-Origin`, and `405 Method Not Allowed` on `OPTIONS` (because BitChord Android is a native OkHttp client).
- **Required for `bassnyamendutmendut` (Vercel + Browser Web UI + Cross-origin clients):**
  Apply CORS headers across all API & manifest routes (via `vercel.json` + route handlers) and answer `OPTIONS` preflight with `204 No Content`:
  - `Access-Control-Allow-Origin: *`
  - `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`
  - `Access-Control-Allow-Headers: Content-Type, Authorization, X-BitChord-Token, X-BitChord-Proof`

### 8.2 `Cache-Control` Policy

| Route Group | `Cache-Control` Header | Additional Headers |
|---|---|---|
| `/manifest.json` | `public, s-maxage=300, stale-while-revalidate=3600` | `Vary: Host, X-Forwarded-Host` |
| `/search`, `/api/search`, `/api/track/*`, `/api/album/*`, `/api/artist/*`, `/api/playlist/*` | `public, s-maxage=3600, stale-while-revalidate=86400` | `Content-Type: application/json` |
| `/stream/[id]`, `/api/download`, `/dash/[id].mpd`, `/api/status` | `no-store` *(or `public, s-maxage=180` max for `/stream/[id]`)* | `Content-Type: application/json` (or `application/dash+xml` for `.mpd`) |
| All error responses (`4xx`, `5xx`) | `no-store` | `Retry-After` on `429`; `WWW-Authenticate: BitChord ...` on `401` auth refusal |
