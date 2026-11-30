import type { AccountProbeStatus, PublicSystemStatus } from "./types";

export interface StatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  strokeColor: string;
  isActive: boolean;
  isWarning: boolean;
}

export function getAccountStatusMeta(status: AccountProbeStatus): StatusMeta {
  switch (status) {
    case "healthy":
      return {
        label: "Aktif",
        badgeClass:
          "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
        dotClass: "bg-emerald-400",
        strokeColor: "#34d399",
        isActive: true,
        isWarning: false,
      };
    case "rate_limited":
      return {
        label: "Rate Limit 429",
        badgeClass:
          "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
        dotClass: "bg-amber-400",
        strokeColor: "#fbbf24",
        isActive: false,
        isWarning: true,
      };
    case "expired":
      return {
        label: "Expired",
        badgeClass:
          "bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
        dotClass: "bg-rose-400",
        strokeColor: "#fb7185",
        isActive: false,
        isWarning: false,
      };
    case "timeout":
    case "error":
    default:
      return {
        label: "Error",
        badgeClass:
          "bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
        dotClass: "bg-rose-400",
        strokeColor: "#fb7185",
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
        "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
      dotClass: "bg-zinc-400",
      pulse: true,
    };
  }
  if (error || !status || status === "offline") {
    return {
      label: "Offline",
      badgeClass:
        "bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
      dotClass: "bg-rose-400",
      pulse: false,
    };
  }
  if (status === "degraded") {
    return {
      label: "Degraded",
      badgeClass:
        "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
      dotClass: "bg-amber-400",
      pulse: false,
    };
  }
  return {
    label: "Operational",
    badgeClass:
      "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
    dotClass: "bg-emerald-400",
    pulse: true,
  };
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
