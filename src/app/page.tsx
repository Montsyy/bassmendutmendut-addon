"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AudioPlayerBar,
  type ActivePlayback,
} from "@/components/AudioPlayerBar";
import { CatalogBrowser } from "@/components/CatalogBrowser";
import { PublicHealthDashboard } from "@/components/PublicHealthDashboard";
import { getSystemStatusMeta } from "@/components/health-utils";
import {
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconLayoutGrid,
  IconLink,
  IconSearch,
  IconShield,
} from "@/components/icons";
import type {
  AddonStream,
  NormalizedTrack,
  PublicStatusResponse,
} from "@/components/types";

type ActiveTab = "dashboard" | "search";
type CopyTarget = "base" | "manifest" | null;

const subscribeEmpty = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => "";

export default function HomePage() {
  const runtimeOrigin = useSyncExternalStore(
    subscribeEmpty,
    getClientOrigin,
    getServerOrigin
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>("dashboard");
  const [statusData, setStatusData] = useState<PublicStatusResponse | null>(
    null
  );
  const [statusLoading, setStatusLoading] = useState<boolean>(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget>(null);
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);

  const loadPublicStatus = useCallback(async () => {
    const res = await fetch("/api/public/status", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Public status check failed (${res.status})`);
    }
    return (await res.json()) as PublicStatusResponse;
  }, []);

  const handleRefreshStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const data = await loadPublicStatus();
      setStatusData(data);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : "Unable to load public pool status"
      );
    } finally {
      setStatusLoading(false);
    }
  }, [loadPublicStatus]);

  useEffect(() => {
    let cancelled = false;
    loadPublicStatus()
      .then((data) => {
        if (!cancelled) {
          setStatusData(data);
          setStatusError(null);
          setStatusLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusError(
            err instanceof Error
              ? err.message
              : "Unable to load public pool status"
          );
          setStatusLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadPublicStatus]);

  const handleFallbackToLossless = useCallback(
    async (track: NormalizedTrack, reason: string) => {
      try {
        const res = await fetch(
          `/stream/${encodeURIComponent(track.id)}?quality=LOSSLESS&atmos=off`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const stream = (await res.json()) as AddonStream;
        if (!stream.url) return;

        setPlayback({
          track,
          stream,
          fallbackNotice: `${reason} Playing 16-bit / 44.1 kHz Lossless CDN fallback.`,
        });
      } catch {
        // Keep current playback state if fallback fails.
      }
    },
    []
  );

  const baseUrl = runtimeOrigin || "";
  const manifestUrl = baseUrl ? `${baseUrl}/manifest.json` : "/manifest.json";

  const handleCopy = async (target: "base" | "manifest", value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? null : prev));
      }, 2000);
    } catch {
      const inputId =
        target === "base" ? "quick-base-url" : "quick-manifest-url";
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.select();
      }
    }
  };

  const statusBadge = getSystemStatusMeta(
    statusData?.system.status,
    statusLoading,
    statusError
  );

  return (
    <div className="min-h-screen pb-28">
      {/* Sticky Minimalist Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="truncate font-mono text-base font-semibold tracking-tight text-[var(--text-primary)] sm:text-lg">
              bassnyamendutmendut
            </h1>
            <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              v2.4
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${statusBadge.badgeClass}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${statusBadge.dotClass} ${
                  statusBadge.pulse ? "animate-pulse" : ""
                }`}
                aria-hidden="true"
              />
              <span>{statusBadge.label}</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/manifest.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <span>/manifest.json</span>
              <IconExternalLink className="h-3.5 w-3.5" />
            </a>
            <Link
              href="/admin"
              aria-label="Open admin panel"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <IconShield className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Quick Connect Bar */}
        <section
          aria-label="BitChord quick connect"
          className="noir-panel rounded-2xl border border-[var(--border-hairline)] p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <IconLink className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                  BitChord Quick Connect
                </h2>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Add source in BitChord via Settings &gt; Sources &gt; Add
                Source using the Manifest URL or Base URL.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:min-w-[540px]">
              {/* Base URL */}
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1.5 pl-3">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="quick-base-url"
                    className="block text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Base URL
                  </label>
                  <input
                    id="quick-base-url"
                    type="text"
                    readOnly
                    value={baseUrl || "Resolving origin..."}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Addon Base URL"
                    className="w-full truncate bg-transparent font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy("base", baseUrl)}
                  disabled={!baseUrl}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--accent-solid)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {copiedTarget === "base" ? (
                    <>
                      <IconCheck className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              {/* Manifest URL */}
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1.5 pl-3">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="quick-manifest-url"
                    className="block text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Manifest URL
                  </label>
                  <input
                    id="quick-manifest-url"
                    type="text"
                    readOnly
                    value={manifestUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Addon Manifest URL"
                    className="w-full truncate bg-transparent font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy("manifest", manifestUrl)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--accent-solid)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                >
                  {copiedTarget === "manifest" ? (
                    <>
                      <IconCheck className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
          <span aria-live="polite" className="sr-only">
            {copiedTarget === "base"
              ? "Base URL copied to clipboard."
              : copiedTarget === "manifest"
                ? "Manifest URL copied to clipboard."
                : ""}
          </span>
        </section>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Primary workspace views"
            className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              id="tab-dashboard"
              aria-selected={activeTab === "dashboard"}
              aria-controls="panel-dashboard"
              onClick={() => setActiveTab("dashboard")}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:text-sm ${
                activeTab === "dashboard"
                  ? "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <IconLayoutGrid className="h-4 w-4" />
              <span>Dashboard</span>
            </button>

            <button
              type="button"
              role="tab"
              id="tab-search"
              aria-selected={activeTab === "search"}
              aria-controls="panel-search"
              onClick={() => setActiveTab("search")}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:text-sm ${
                activeTab === "search"
                  ? "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <IconSearch className="h-4 w-4" />
              <span>Search &amp; Download</span>
            </button>
          </div>
        </div>

        {/* Tab Panels */}
        <div
          id="panel-dashboard"
          role="tabpanel"
          aria-labelledby="tab-dashboard"
          hidden={activeTab !== "dashboard"}
        >
          <PublicHealthDashboard
            data={statusData}
            loading={statusLoading}
            error={statusError}
            onRefresh={() => void handleRefreshStatus()}
          />
        </div>

        <div
          id="panel-search"
          role="tabpanel"
          aria-labelledby="tab-search"
          hidden={activeTab !== "search"}
        >
          <CatalogBrowser
            activeTrackId={playback?.track.id ?? null}
            onPlayStream={setPlayback}
          />
        </div>
      </main>

      <AudioPlayerBar
        playback={playback}
        onFallbackToLossless={(track, reason) => {
          void handleFallbackToLossless(track, reason);
        }}
        onClose={() => setPlayback(null)}
      />
    </div>
  );
}
