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

interface ManifestStatusPanelProps {
  manifest: AdminManifestResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type CopyTarget =
  | "tidal-manifest"
  | "tidal-base"
  | "netease-manifest"
  | "netease-base"
  | "archive-manifest"
  | "archive-base"
  | null;

export function ManifestStatusPanel({
  manifest,
  loading,
  error,
  onRefresh,
}: ManifestStatusPanelProps) {
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget>(null);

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
  const tidalManifestUrl = manifest?.manifestUrl ?? "";
  const neteaseBaseUrl =
    manifest?.neteaseBaseUrl ?? (baseUrl ? `${baseUrl}/netease` : "");
  const neteaseManifestUrl =
    manifest?.neteaseManifestUrl ??
    (baseUrl ? `${baseUrl}/netease/manifest.json` : "");
  const archiveBaseUrl =
    manifest?.archiveBaseUrl ?? (baseUrl ? `${baseUrl}/archive` : "");
  const archiveManifestUrl =
    manifest?.archiveManifestUrl ??
    (baseUrl ? `${baseUrl}/archive/manifest.json` : "");

  const versionLabel = manifest?.version ? `v${manifest.version}` : "v5.5.0";

  const lanes = [
    {
      id: "tidal" as const,
      label: "Jalur Utama (Tidal)",
      badge: "Primary · Hi-Res / Lossless",
      description: "Dedicated multi-account Tidal pool route.",
      manifestUrl: tidalManifestUrl,
      baseUrl,
      manifestTarget: "tidal-manifest" as const,
      baseTarget: "tidal-base" as const,
      inputId: "admin-tidal-manifest-url-field",
      baseInputId: "admin-tidal-base-url-field",
      icon: <IconRadio className="h-3.5 w-3.5 text-emerald-400" />,
    },
    {
      id: "netease" as const,
      label: "Jalur NetEase (Non-VIP)",
      badge: "Dedicated · Non-VIP",
      description: "Isolated NetEase Cloud Music route with strict Non-VIP filtering.",
      manifestUrl: neteaseManifestUrl,
      baseUrl: neteaseBaseUrl,
      manifestTarget: "netease-manifest" as const,
      baseTarget: "netease-base" as const,
      inputId: "admin-netease-manifest-url-field",
      baseInputId: "admin-netease-base-url-field",
      icon: <IconMusic className="h-3.5 w-3.5 text-sky-400" />,
    },
    {
      id: "archive" as const,
      label: "Jalur Internet Archive",
      badge: "Dedicated · Public Audio",
      description: "Isolated Archive.org audio route (24-bit FLAC / MP3 / Ogg).",
      manifestUrl: archiveManifestUrl,
      baseUrl: archiveBaseUrl,
      manifestTarget: "archive-manifest" as const,
      baseTarget: "archive-base" as const,
      inputId: "admin-archive-manifest-url-field",
      baseInputId: "admin-archive-base-url-field",
      icon: <IconArchive className="h-3.5 w-3.5 text-zinc-300" />,
    },
  ];

  return (
    <section
      aria-labelledby="admin-manifest-heading"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <IconLink className="h-4 w-4 text-emerald-400" />
            <h2
              id="admin-manifest-heading"
              className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              Private BitChord Manifests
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
            Add any of the 3 separated private manifest URLs in BitChord via
            Settings &gt; Sources &gt; Add Source. Unauthenticated root manifest
            and stream routes return 403 Forbidden.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh admin manifest URLs"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--accent-solid)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <IconRefresh
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          <span>{loading ? "Loading..." : "Refresh URLs"}</span>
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

      <div className="mt-5 space-y-3.5">
        {lanes.map((lane) => {
          const isManifestCopied = copiedTarget === lane.manifestTarget;
          const isBaseCopied = copiedTarget === lane.baseTarget;

          return (
            <div
              key={lane.id}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                    {lane.icon}
                  </span>
                  <label
                    htmlFor={lane.inputId}
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {lane.label}
                  </label>
                  <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                    {lane.badge}
                  </span>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {lane.description}
                </span>
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  id={lane.inputId}
                  type="text"
                  readOnly
                  value={
                    lane.manifestUrl ||
                    (loading ? "Loading private manifest URL..." : "Unavailable")
                  }
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={`${lane.label} Manifest URL`}
                  className="min-h-[40px] w-full min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                />

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        lane.manifestTarget,
                        lane.inputId,
                        lane.manifestUrl
                      )
                    }
                    disabled={!lane.manifestUrl}
                    aria-label={`Copy ${lane.label} Manifest URL`}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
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

                  {lane.manifestUrl && (
                    <a
                      href={lane.manifestUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${lane.label} manifest JSON`}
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
                    id={lane.baseInputId}
                    type="text"
                    readOnly
                    value={
                      lane.baseUrl ||
                      (loading ? "Loading base URL..." : "Unavailable")
                    }
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label={`${lane.label} Base URL`}
                    className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-[var(--text-secondary)] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      lane.baseTarget,
                      lane.baseInputId,
                      lane.baseUrl
                    )
                  }
                  disabled={!lane.baseUrl}
                  aria-label={`Copy ${lane.label} Base URL`}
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
          );
        })}
      </div>

      <span aria-live="polite" className="sr-only">
        {copiedTarget ? `${copiedTarget} copied to clipboard.` : ""}
      </span>
    </section>
  );
}
