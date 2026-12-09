export type UiQualityTier = "HIGH" | "LOSSLESS" | "HI_RES_LOSSLESS";

export type CatalogSource = "tidal" | "netease" | "archive";

export interface CoverArt {
  sm: string;
  md: string;
  lg: string;
}

export interface AudioQualityInfo {
  tier: "LOW" | "HIGH" | "LOSSLESS" | "HI_RES_LOSSLESS" | "DOLBY_ATMOS";
  bitDepth: number | null;
  sampleRate: number | null;
  codec: string;
  label: string;
}

export interface NormalizedTrack {
  id: string;
  title: string;
  artist: string;
  artists: string[];
  album: string;
  albumId?: string;
  albumArtist?: string;
  trackNumber: number | null;
  discNumber: number | null;
  releaseDate: string | null;
  year: number | null;
  duration: number | null;
  isrc: string | null;
  explicit: boolean;
  audioQuality: AudioQualityInfo;
  audioModes: string[];
  coverArt: CoverArt | null;
  artworkURL: string | null;
  albumArtworkURL: string | null;
  format: string;
}

export interface NormalizedAlbum {
  id: string;
  title: string;
  artists: string[];
  albumArtist: string;
  releaseDate: string | null;
  year: number | null;
  numberOfTracks: number | null;
  numberOfVolumes: number | null;
  duration: number | null;
  explicit: boolean;
  upc: string | null;
  copyright: string | null;
  audioQuality: string;
  audioModes: string[];
  coverArt: CoverArt | null;
  tracks?: NormalizedTrack[];
}

export interface AddonStream {
  url: string;
  format: string;
  quality: string;
  codec: string;
  container: string;
  manifest: "none" | "dash" | "hls";
  encrypted: false;
  sampleRate: number | null;
  bitDepth: number | null;
  bitrate: number | null;
  isAtmos: boolean;
  audioMode: string;
  expiresAt: string;
}

export interface StatusResponse {
  status: "operational" | "unconfigured" | "degraded";
  addon: {
    id: string;
    name: string;
    version: string;
  };
  origin: string;
  baseUrl?: string;
  manifestUrl: string;
  accounts: {
    configured: number;
    healthy: number;
    inCooldown: number;
    list: Array<{
      id: string;
      countryCode: string;
      healthy: boolean;
      cooldownUntil: string | null;
    }>;
  };
  cacheBackend: "upstash" | "kv" | "memory";
  timestamp: string;
}

export interface AdminManifestResponse {
  name: string;
  version: string;
  origin: string;
  manifestKey: string;
  baseUrl: string;
  manifestUrl: string;
  searchUrl: string;
  streamBaseUrl: string;
  keySource: "env" | "derived";
}

export interface VercelSyncPayload {
  accounts?: Array<{
    id: string;
    clientId: string;
    clientSecret: string;
    refreshToken: string;
    countryCode: string;
  }>;
  removeIds?: string[];
  merge?: boolean;
  neteaseApiUrl?: string;
}

export interface DownloadMetadataResponse {
  track: NormalizedTrack;
  stream: AddonStream;
  filename: string;
  directUrl: string;
  isDash: boolean;
}

export interface ApiErrorPayload {
  error?: string;
  code?: string;
  message?: string;
}

export type PublicSystemStatus = "operational" | "degraded" | "offline";

export type AccountProbeStatus =
  | "healthy"
  | "rate_limited"
  | "expired"
  | "error"
  | "timeout";

export interface PublicAccountHealth {
  slot: string;
  countryCode: string;
  status: AccountProbeStatus;
  latencyMs: number;
  tier: string | null;
  detail: string;
}

export type DedicatedRouteHealthStatus = "healthy" | "degraded" | "offline";

export interface DedicatedNeteaseHealth {
  status: DedicatedRouteHealthStatus;
  latencyMs: number;
  mode: "direct" | "custom-api";
  detail: string;
}

export interface DedicatedArchiveHealth {
  status: DedicatedRouteHealthStatus;
  latencyMs: number;
  detail: string;
}

export interface DedicatedRoutesHealth {
  netease: DedicatedNeteaseHealth;
  archive: DedicatedArchiveHealth;
}

export interface PublicStatusResponse {
  version: "5.7.0" | string;
  system: {
    status: PublicSystemStatus;
    region: string;
    mode: string;
    failoverEnabled: boolean;
    checkedAt: string;
  };
  summary: {
    totalAccounts: number;
    healthyCount: number;
    rateLimitedCount: number;
    expiredCount: number;
    errorCount: number;
    avgLatencyMs: number;
  };
  pipeline: {
    strategy: string;
    timeoutMs: number;
    activeSlotIndex: number | null;
    healthySlots: string[];
    bypassedSlots: string[];
    activeSlotsCount: number;
    bypassedSlotsCount: number;
  };
  accounts: PublicAccountHealth[];
  dedicatedRoutes?: DedicatedRoutesHealth;
}

export interface PublicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string | null;
  duration: number | null;
  source: CatalogSource;
  qualityLabel: string;
  explicit?: boolean;
}

export interface PublicSearchResponse {
  source: CatalogSource;
  tracks: PublicTrack[];
}

export type PublicQualityOption = "max" | "lossless" | "high";

export interface PublicStreamResponse {
  id: string;
  source: CatalogSource;
  streamUrl: string;
  qualityLabel: string;
  codec: string;
  mimeType: string;
  manifest?: "none" | "dash";
  expiresAt: string;
}

export interface QueueItem {
  uid: string;
  track: PublicTrack;
  stream: PublicStreamResponse | null;
  fallbackStage?: "none" | "lossless" | "high";
}
