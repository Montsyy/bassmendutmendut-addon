"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  IconAlertCircle,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconRefresh,
} from "./icons";
import type { StatusResponse } from "./types";

interface StatusBadgeStyle {
  label: string;
  classes: string;
  dotClass: string;
}

function getStatusBadge(
  statusData: StatusResponse | null,
  loading: boolean,
  error: string | null
): StatusBadgeStyle {
  if (loading && !statusData) {
    return {
      label: "Checking",
      classes:
        "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
      dotClass: "bg-zinc-400",
    };
  }
  if (error || !statusData) {
    return {
      label: "Offline",
      classes:
        "bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
      dotClass: "bg-red-600",
    };
  }
  if (statusData.status === "operational") {
    return {
      label: "Operational",
      classes:
        "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
      dotClass: "bg-emerald-600",
    };
  }
  if (statusData.status === "degraded") {
    return {
      label: "Degraded",
      classes:
        "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
      dotClass: "bg-amber-600",
    };
  }
  return {
    label: "Unconfigured",
    classes:
      "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
    dotClass: "bg-amber-600",
  };
}

const subscribeEmpty = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => "";

export function ManifestStatusPanel() {
  const runtimeOrigin = useSyncExternalStore(
    subscribeEmpty,
    getClientOrigin,
    getServerOrigin
  );
  const [statusData, setStatusData] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const loadStatus = useCallback(async () => {
    const res = await fetch("/api/status", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Status check failed (${res.status})`);
    }
    return (await res.json()) as StatusResponse;
  }, []);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await loadStatus();
      setStatusData(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load addon status"
      );
    } finally {
      setLoading(false);
    }
  }, [loadStatus]);

  useEffect(() => {
    let cancelled = false;
    loadStatus()
      .then((data) => {
        if (!cancelled) {
          setStatusData(data);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load addon status"
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadStatus]);

  const effectiveOrigin = runtimeOrigin || statusData?.origin || "";
  const manifestUrl = effectiveOrigin
    ? `${effectiveOrigin}/manifest.json`
    : "/manifest.json";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(manifestUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const input = document.getElementById(
        "manifest-url-field"
      ) as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.select();
      }
    }
  };

  const badge = getStatusBadge(statusData, loading, error);
  const addonName = statusData?.addon?.name || "bassnyamendutmendut";
  const addonVersion = statusData?.addon?.version || "1.0.0";

  return (
    <section
      aria-labelledby="status-panel-heading"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="status-panel-heading"
              className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {addonName}
            </h2>
            <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]">
              v{addonVersion}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.classes}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`}
                aria-hidden="true"
              />
              {badge.label}
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Runtime BitChord manifest and Tidal account pool health
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          aria-label="Refresh API status"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <IconRefresh
            className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-3 text-sm text-[var(--status-err-text)]"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusData && statusData.status === "unconfigured" && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3.5 py-3 text-sm text-[var(--status-warn-text)]"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            No Tidal accounts configured. Add{" "}
            <code className="font-mono text-xs font-semibold">
              TIDAL_ACCOUNTS
            </code>{" "}
            or{" "}
            <code className="font-mono text-xs font-semibold">
              TIDAL_ACCOUNT_1
            </code>{" "}
            in environment variables to enable search and streaming.
          </span>
        </div>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-3">
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Active Tidal Accounts
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
            {statusData
              ? `${statusData.accounts.healthy} / ${statusData.accounts.configured}`
              : "--"}
          </div>
          {statusData && statusData.accounts.inCooldown > 0 && (
            <div className="mt-0.5 text-xs text-[var(--status-warn-text)]">
              {statusData.accounts.inCooldown} in cooldown
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-3">
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Token Cache
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
            {statusData ? statusData.cacheBackend : "--"}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Zero-proxy audio delivery
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-3">
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Protocol
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
            BitChord v1
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
            BTS and MPEG-DASH MPD
          </div>
        </div>
      </div>

      <div className="mt-5">
        <label
          htmlFor="manifest-url-field"
          className="block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
        >
          Dynamic Manifest URL
        </label>
        <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
          <input
            id="manifest-url-field"
            type="text"
            readOnly
            value={manifestUrl}
            aria-label="Dynamic manifest URL"
            onFocus={(e) => e.currentTarget.select()}
            className="min-h-[44px] w-full min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 font-mono text-sm text-[var(--text-primary)]"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--accent-solid)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] sm:flex-initial"
            >
              {copied ? (
                <>
                  <IconCheck className="h-4 w-4" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <IconCopy className="h-4 w-4" />
                  <span>Copy Manifest URL</span>
                </>
              )}
            </button>

            <a
              href="/manifest.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
            >
              <span>Open JSON</span>
              <IconExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>
            Add to BitChord via Settings &gt; Sources &gt; Add Source and paste
            the URL above.
          </span>
          <span aria-live="polite" className="sr-only">
            {copied ? "Manifest URL copied to clipboard." : ""}
          </span>
        </div>
      </div>
    </section>
  );
}
