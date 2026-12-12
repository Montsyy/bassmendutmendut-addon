import type {
  AccountProbeStatus,
  DedicatedRouteHealthStatus,
  PublicSystemStatus,
} from "./types";

export interface StatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  strokeColor: string;
  isActive: boolean;
  isWarning: boolean;
}

export interface RouteStatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  textClass: string;
  active: boolean;
  offline: boolean;
}

export function formatShortVersion(version: string | null | undefined): string {
  const raw = (version ?? "5.7.0").trim().replace(/^v/i, "");
  const parts = raw.split(".");
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `v${parts[0]}.${parts[1]}`;
  }
  return raw ? `v${raw}` : "v5.9";
}

export function getAccountStatusMeta(status: AccountProbeStatus): StatusMeta {
  switch (status) {
    case "healthy":
      return {
        label: "Aktif",
        badgeClass: "bg-success-container text-on-success-container",
        dotClass: "bg-success",
        strokeColor: "var(--success)",
        isActive: true,
        isWarning: false,
      };
    case "rate_limited":
      return {
        label: "Rate Limit 429",
        badgeClass: "bg-warning-container text-on-warning-container",
        dotClass: "bg-warning",
        strokeColor: "var(--warning)",
        isActive: false,
        isWarning: true,
      };
    case "expired":
      return {
        label: "Expired",
        badgeClass: "bg-error-container text-on-error-container",
        dotClass: "bg-error",
        strokeColor: "var(--error)",
        isActive: false,
        isWarning: false,
      };
    case "timeout":
    case "error":
    default:
      return {
        label: "Error",
        badgeClass: "bg-error-container text-on-error-container",
        dotClass: "bg-error",
        strokeColor: "var(--error)",
        isActive: false,
        isWarning: false,
      };
  }
}

export function getSystemStatusMeta(
  status: PublicSystemStatus | null | undefined,
  loading: boolean,
  error: string | null
): {
  label: string;
  badgeClass: string;
  dotClass: string;
  pulse: boolean;
} {
  if (loading && !status) {
    return {
      label: "Checking",
      badgeClass:
        "bg-surface-container-high text-on-surface-variant border border-outline-variant",
      dotClass: "bg-outline",
      pulse: true,
    };
  }
  if (error || !status || status === "offline") {
    return {
      label: "Offline",
      badgeClass: "bg-error-container text-on-error-container",
      dotClass: "bg-error",
      pulse: false,
    };
  }
  if (status === "degraded") {
    return {
      label: "Degraded",
      badgeClass: "bg-warning-container text-on-warning-container",
      dotClass: "bg-warning",
      pulse: false,
    };
  }
  return {
    label: "Operational",
    badgeClass: "bg-success-container text-on-success-container",
    dotClass: "bg-success",
    pulse: true,
  };
}

export function getRouteStatusMeta(
  status: DedicatedRouteHealthStatus | undefined,
  loading: boolean
): RouteStatusMeta {
  if (loading && !status) {
    return {
      label: "Checking",
      badgeClass:
        "bg-surface-container-high text-on-surface-variant border border-outline-variant",
      dotClass: "bg-outline",
      textClass: "text-on-surface-variant",
      active: false,
      offline: false,
    };
  }
  switch (status) {
    case "healthy":
      return {
        label: "Healthy",
        badgeClass: "bg-success-container text-on-success-container",
        dotClass: "bg-success",
        textClass: "text-success",
        active: true,
        offline: false,
      };
    case "degraded":
      return {
        label: "Degraded",
        badgeClass: "bg-warning-container text-on-warning-container",
        dotClass: "bg-warning",
        textClass: "text-warning",
        active: false,
        offline: false,
      };
    case "offline":
    default:
      return {
        label: "Offline",
        badgeClass: "bg-error-container text-on-error-container",
        dotClass: "bg-error",
        textClass: "text-error",
        active: false,
        offline: true,
      };
  }
}

export function formatCheckedAt(iso: string | null | undefined): string {
  if (!iso) return "--";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) {
    return "--";
  }
  return `${Math.round(ms)} ms`;
}

export function formatQualityTier(tier: string | null | undefined): string {
  if (!tier) return "--";
  switch (tier) {
    case "HI_RES_LOSSLESS":
      return "Hi-Res FLAC";
    case "LOSSLESS":
      return "Lossless FLAC";
    case "DOLBY_ATMOS":
      return "Dolby Atmos";
    case "HIGH":
      return "High AAC";
    case "LOW":
      return "Low AAC";
    default:
      return tier;
  }
}
