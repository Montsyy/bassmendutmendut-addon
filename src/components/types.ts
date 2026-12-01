export type UiQualityTier = "HI_RES_LOSSLESS" | "LOSSLESS" | "HIGH" | "LOW";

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
  mediaMetadata?: { tags: string[] };
  isFlac?: boolean;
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

export interface PublicUpstreamSummary {
  total: number;
  enabled: number;
  healthy: number;
  unreachable: number;
  lastCheckedAt: string | null;
}

export interface PublicStatusResponse {
  version: string;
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
  upstreams?: PublicUpstreamSummary;
}

export type UpstreamStatus = "healthy" | "unreachable" | "unknown";

export interface UpstreamAddon {
  id: string;
  label: string;
  baseUrl: string;
  enabled: boolean;
  supportsSearch: boolean;
  priority: number;
  version?: string | null;
  lastStatus?: UpstreamStatus;
  latencyMs?: number | null;
}

export interface DiscoveredUpstream {
  id: string;
  label: string;
  baseUrl: string;
  enabled: boolean;
  supportsSearch: boolean;
  priority: number;
  version?: string | null;
  lastStatus?: UpstreamStatus;
  latencyMs?: number | null;
  error?: string;
}

export interface UpstreamTestResult {
  id: string;
  label: string;
  status: "healthy" | "unreachable";
  latencyMs: number | null;
  version?: string | null;
  searchOk?: boolean;
  circuitOpen: boolean;
  checkedAt: string;
}
