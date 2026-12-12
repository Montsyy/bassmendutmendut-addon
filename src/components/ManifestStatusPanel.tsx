"use client";

import { useState } from "react";
import {
  IconAlertCircle,
  IconArchive,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconLink,
  IconMusic,
  IconRadio,
  IconRefresh,
  IconVerifiedUser,
} from "./icons";
import type { AdminManifestResponse } from "./types";

const MANIFEST_LANES = [
  {
    id: "tidal",
    name: "Tidal",
    note: "Best-Available Quality · Hi-Res / Lossless",
    icon: <IconRadio className="h-4 w-4 text-primary" />,
  },
  {
    id: "netease",
    name: "NetEase Non-VIP",
    note: "Strict Non-VIP · Lossless / MP3 320",
    icon: <IconMusic className="h-4 w-4 text-tertiary" />,
  },
  {
    id: "archive",
    name: "Internet Archive",
    note: "Public Audio · 24-bit FLAC / MP3 / Ogg",
    icon: <IconArchive className="h-4 w-4 text-success" />,
  },
] as const;

interface ManifestStatusPanelProps {
  manifest: AdminManifestResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type CopyTarget = "manifest" | "base" | null;

function formatVersionBadge(version?: string): string {
  if (!version) return "v5.9";
  const cleaned = version.trim().replace(/^v/i, "");
  const parts = cleaned.split(".");
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `v${parts[0]}.${parts[1]}`;
  }
  return cleaned ? `v${cleaned}` : "v5.9";
}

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
  const versionLabel = formatVersionBadge(manifest?.version);
  const isManifestCopied = copiedTarget === "manifest";
  const isBaseCopied = copiedTarget === "base";

  return (
    <section
      aria-labelledby="admin-manifest-heading"
      className="flex flex-col gap-6 rounded-lg bg-surface-container-low border border-outline-variant p-5 sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline-variant pb-4">
        <div className="flex flex-col gap-1.5 max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <IconLink className="h-5 w-5 text-primary shrink-0" />
            <h2
              id="admin-manifest-heading"
              className="font-headline text-headline-md text-on-surface"
            >
              Private BitChord Manifest
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-sm">
              {versionLabel}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
              <IconVerifiedUser className="h-3.5 w-3.5 shrink-0" />
              <span>Admin-Only</span>
            </span>
            {manifest && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-container text-outline border border-outline-variant font-label text-label-sm">
                {manifest.keySource === "env"
                  ? "ADMIN_MANIFEST_KEY"
                  : "Derived Key"}
              </span>
            )}
          </div>
          <p className="font-body text-body-sm text-on-surface-variant text-pretty">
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
          className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center justify-center gap-2 rounded-md bg-surface-container border border-outline-variant px-4 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60"
        >
          <IconRefresh
            className={`h-4 w-4 text-primary shrink-0 ${loading ? "animate-spin" : ""}`}
          />
          <span>{loading ? "Loading..." : "Refresh URL"}</span>
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-error bg-error-container px-4 py-3 text-body-sm text-on-error-container"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Unified Addon Manifest URL Well */}
      <div className="flex flex-col gap-3 rounded-md bg-surface-container-lowest border border-outline-variant p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="admin-manifest-url-field"
              className="font-label text-label-lg text-on-surface"
            >
              Unified Addon Manifest URL
            </label>
            <span className="rounded-md bg-surface-container px-2 py-0.5 font-label text-label-sm text-on-surface-variant">
              Tidal + NetEase Non-VIP + Internet Archive
            </span>
          </div>
          <span className="font-label text-label-sm text-outline">
            Parallel search &amp; direct CDN routing
          </span>
        </div>

        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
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
            className="min-h-[44px] w-full min-w-0 flex-1 rounded-md bg-surface-container border border-outline-variant px-4 py-2 font-mono text-mono-md text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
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
              className="inline-flex min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-md bg-primary text-on-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary px-4 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isManifestCopied ? (
                <>
                  <IconCheck className="h-4 w-4 shrink-0" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <IconCopy className="h-4 w-4 shrink-0" />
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
                className="inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-2 rounded-md bg-surface-container border border-outline-variant px-4 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change"
              >
                <span>JSON</span>
                <IconExternalLink className="h-4 w-4 shrink-0" />
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 font-mono text-mono-sm uppercase tracking-wider text-outline">
              BASE URL:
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
              className="min-w-0 flex-1 bg-transparent font-mono text-mono-sm text-outline focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              void handleCopy("base", "admin-base-url-field", baseUrl)
            }
            disabled={!baseUrl}
            aria-label="Copy Private Base URL"
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-sm px-2.5 py-1 font-label text-label-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isBaseCopied ? (
              <>
                <IconCheck className="h-3.5 w-3.5 text-success shrink-0" />
                <span>Copied Base</span>
              </>
            ) : (
              <>
                <IconCopy className="h-3.5 w-3.5 shrink-0" />
                <span>Copy Base</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Individual Source Manifest Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {MANIFEST_LANES.map((lane) => {
          const isCopied = copiedLane === lane.id;
          return (
            <article
              key={lane.id}
              className="h-full flex flex-col justify-between gap-4 p-4 rounded-md bg-surface-container border border-outline-variant"
            >
              <header className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-container-low border border-outline-variant">
                    {lane.icon}
                  </span>
                  <h3 className="font-title text-title-md text-on-surface">
                    {lane.name}
                  </h3>
                </div>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {lane.note}
                </p>
              </header>
              <footer className="flex items-center justify-between pt-3 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => void handleCopyLane(lane.id, manifestUrl)}
                  disabled={!manifestUrl}
                  aria-label={`Salin manifest untuk ${lane.name}`}
                  className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-2 px-3.5 py-1.5 rounded-md bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change font-label text-label-lg disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isCopied ? (
                    <>
                      <IconCheck className="h-3.5 w-3.5 text-success shrink-0" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span>Salin Manifest</span>
                    </>
                  )}
                </button>
              </footer>
            </article>
          );
        })}
      </div>

      <span aria-live="polite" className="sr-only">
        {copiedTarget ? `${copiedTarget} copied to clipboard.` : ""}
        {copiedLane ? `${copiedLane} manifest copied to clipboard.` : ""}
      </span>
    </section>
  );
}
