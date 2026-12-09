"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PublicHealthDashboard } from "@/components/PublicHealthDashboard";
import { PublicMusicExplorer } from "@/components/PublicMusicExplorer";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  formatShortVersion,
  getSystemStatusMeta,
} from "@/components/health-utils";
import { IconAdmin, IconLock, IconSpeed } from "@/components/icons";
import type { PublicStatusResponse } from "@/components/types";

export default function HomePage() {
  const [statusData, setStatusData] = useState<PublicStatusResponse | null>(
    null
  );
  const [statusLoading, setStatusLoading] = useState<boolean>(true);
  const [statusError, setStatusError] = useState<string | null>(null);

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

  const statusBadge = getSystemStatusMeta(
    statusData?.system.status,
    statusLoading,
    statusError
  );
  const versionLabel = formatShortVersion(statusData?.version);

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-surface-container-lowest via-surface to-surface-container-low text-on-surface">
      {/* Shared App Header */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest border-b border-outline-variant transition-colors duration-state-change ease-state-change">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-page-margin py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm min-w-0">
            <Link
              href="/"
              className="font-headline text-headline-md text-on-surface hover:text-primary transition-colors duration-state-change ease-state-change"
            >
              bassnyamendutmendut
            </Link>
            <span
              role="status"
              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-sm"
            >
              {versionLabel}
            </span>
            <span
              role="status"
              className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${statusBadge.badgeClass}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${statusBadge.dotClass} ${
                  statusBadge.pulse ? "status-dot-pulse" : ""
                }`}
                aria-hidden="true"
              />
              <span>{statusBadge.label}</span>
            </span>
            <span
              role="status"
              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-sm"
            >
              <IconLock className="h-3.5 w-3.5" />
              <span>Private</span>
            </span>
          </div>

          <nav
            aria-label="Navigasi utama"
            className="flex flex-wrap items-center gap-gutter-sm"
          >
            <ThemeToggle />
            <Link
              href="/performance"
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              <IconSpeed className="h-4 w-4 text-primary" />
              <span>Performance</span>
            </Link>
            <Link
              href="/admin"
              aria-label="Admin Workspace"
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              <IconAdmin className="h-4 w-4 text-primary" />
              <span>Admin</span>
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-page-margin py-gutter-xl pb-44 sm:pb-32 flex flex-col gap-section">
        {/* Hero Summary */}
        <section
          aria-label="Pengantar dashboard"
          className="flex flex-col gap-gutter-sm max-w-3xl"
        >
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance">
            Tiga jalur langsung, pemutar web publik, dan telemetri pool real-time.
          </h1>
          <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-prose">
            Cari dan putar musik katalog Tidal hingga Hi-Res Lossless (24-bit
            FLAC) langsung di browser, serta pantau kesehatan ketiga jalur
            layanan secara real-time. Manifest BitChord dan manajemen akun tetap
            privat di workspace Admin.
          </p>
        </section>

        <PublicMusicExplorer />

        <PublicHealthDashboard
          data={statusData}
          loading={statusLoading}
          error={statusError}
          onRefresh={() => void handleRefreshStatus()}
        />
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-lowest">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-page-margin py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm font-mono text-mono-sm text-outline">
          <span>bassnyamendutmendut {versionLabel}</span>
          <span>Zero-proxy direct CDN playback &amp; read-only telemetry</span>
        </div>
      </footer>
    </div>
  );
}
