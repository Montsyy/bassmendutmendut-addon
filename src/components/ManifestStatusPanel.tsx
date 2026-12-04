"use client";

import { useState } from "react";
import {
  IconAlertCircle,
  IconArchive,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconLink,
  IconLock,
  IconMusic,
  IconRadio,
  IconRefresh,
} from "./icons";
import type { AdminManifestResponse } from "./types";

const MANIFEST_LANES = [
  {
    id: "tidal",
    name: "Tidal",
    note: "Best-Available Quality · Hi-Res / Lossless",
    borderClass: "gradient-border-tidal",
    textClass: "text-gradient-tidal",
    icon: <IconRadio className="h-4 w-4 text-cyan-500" />,
  },
  {
    id: "netease",
    name: "NetEase Non-VIP",
    note: "Strict Non-VIP · Lossless / MP3 320",
    borderClass: "gradient-border-netease",
    textClass: "text-gradient-netease",
    icon: <IconMusic className="h-4 w-4 text-orange-500" />,
  },
  {
    id: "archive",
    name: "Internet Archive",
    note: "Public Audio · 24-bit FLAC / MP3 / Ogg",
    borderClass: "gradient-border-archive",
    textClass: "text-gradient-archive",
    icon: <IconArchive className="h-4 w-4 text-emerald-500" />,
  },
] as const;

interface ManifestStatusPanelProps {
  manifest: AdminManifestResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type CopyTarget = "manifest" | "base" | null;

export function ManifestStatusPanel({
  manifest,
  loading,
  error,
  onRefresh,
}: ManifestStatusPanelProps) {
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget>(null);
  const [copiedLane, setCopiedLane] = useState<string | null>(null);

  const handleCopyLane = async (laneId: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLane(laneId);
      setTimeout(() => {
        setCopiedLane((prev) => (prev === laneId ? null : prev));
      }, 2000);
    } catch {
      // Fallback: fokus ke field manifest agar bisa disalin manual.
      const input = document.getElementById(
        "admin-manifest-url-field"
      ) as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.select();
      }
    }
  };

  const handleCopy = async (
    target: Exclude<CopyTarget, null>,
    inputId: string,
    value: string
  ) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? null : prev));
      }, 2000);
    } catch {
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.select();
      }
    }
  };

  const baseUrl = manifest?.baseUrl ?? "";
  const manifestUrl = manifest?.manifestUrl ?? "";
  const versionLabel = manifest?.version ? `v${manifest.version}` : "v5.5.0";
  const isManifestCopied = copiedTarget === "manifest";
  const isBaseCopied = copiedTarget === "base";

  return (
    <section
      aria-labelledby="admin-manifest-heading"
      className="gradient-border relative overflow-hidden rounded-2xl p-5 sm:p-6"
    >
      <div
        aria-hidden="true"
        className="lane-accent-bar absolute inset-x-0 top-0"
        style={{ background: "var(--grad-brand)" }}
      />
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <IconLink className="h-4 w-4 text-emerald-400" />
            <h2
              id="admin-manifest-heading"
              className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              Private BitChord Manifest
            </h2>
            <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              {versionLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--status-ok-text)]">
              <IconLock className="h-3 w-3" />
              <span>Admin-Only</span>
            </span>
            {manifest && (
              <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                {manifest.keySource === "env"
                  ? "ADMIN_MANIFEST_KEY"
                  : "Derived Key"}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Single unified manifest URL for Tidal, NetEase Non-VIP, and
            Internet Archive. Add in BitChord via Settings &gt; Sources &gt; Add
            Source. Unauthenticated root manifest and stream routes return 403
            Forbidden.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh admin manifest URL"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--accent-solid)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <IconRefresh
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          <span>{loading ? "Loading..." : "Refresh URL"}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-3 text-xs text-[var(--status-err-text)]"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="admin-manifest-url-field"
              className="text-xs font-semibold text-[var(--text-primary)]"
            >
              Unified Addon Manifest URL
            </label>
            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
              Tidal + NetEase Non-VIP + Internet Archive
            </span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            Parallel search &amp; direct CDN routing
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            id="admin-manifest-url-field"
            type="text"
            readOnly
            value={
              manifestUrl ||
              (loading ? "Loading private manifest URL..." : "Unavailable")
            }
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Private BitChord Manifest URL"
            className="min-h-[40px] w-full min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
          />

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  "manifest",
                  "admin-manifest-url-field",
                  manifestUrl
                )
              }
              disabled={!manifestUrl}
              aria-label="Copy Private Manifest URL"
              className="btn-gradient inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors disabled:opacity-50"
            >
              {isManifestCopied ? (
                <>
                  <IconCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <IconCopy className="h-3.5 w-3.5" />
                  <span>Copy Manifest</span>
                </>
              )}
            </button>

            {manifestUrl && (
              <a
                href={manifestUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Open private manifest JSON"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-page)]"
              >
                <span>JSON</span>
                <IconExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Base URL
            </span>
            <input
              id="admin-base-url-field"
              type="text"
              readOnly
              value={
                baseUrl || (loading ? "Loading base URL..." : "Unavailable")
              }
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Private BitChord Base URL"
              className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-[var(--text-secondary)] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              void handleCopy("base", "admin-base-url-field", baseUrl)
            }
            disabled={!baseUrl}
            aria-label="Copy Private Base URL"
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            {isBaseCopied ? (
              <>
                <IconCheck className="h-3 w-3 text-emerald-400" />
                <span>Copied Base</span>
              </>
            ) : (
              <>
                <IconCopy className="h-3 w-3" />
                <span>Copy Base</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Tiga jalur dalam satu manifest — masing-masing dengan One-Click Copy */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {MANIFEST_LANES.map((lane) => {
          const isCopied = copiedLane === lane.id;
          return (
            <div
              key={lane.id}
              className={`${lane.borderClass} rounded-xl p-4 transition-transform duration-150 hover:-translate-y-0.5`}
            >
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                  {lane.icon}
                </span>
                <h3
                  className={`${lane.textClass} text-sm font-bold tracking-tight`}
                >
                  {lane.name}
                </h3>
              </div>
              <p className="mt-2 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {lane.note}
              </p>
              <button
                type="button"
                onClick={() => void handleCopyLane(lane.id, manifestUrl)}
                disabled={!manifestUrl}
                aria-label={`Salin manifest untuk ${lane.name}`}
                className="btn-admin-glow mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
              >
                {isCopied ? (
                  <>
                    <IconCheck className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <IconCopy className="h-3.5 w-3.5" />
                    <span>Salin Manifest</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      <span aria-live="polite" className="sr-only">
        {copiedTarget ? `${copiedTarget} copied to clipboard.` : ""}
      </span>
    </section>
  );
}
