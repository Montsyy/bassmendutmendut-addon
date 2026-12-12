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
import { IconAdmin, IconLock, IconRadio, IconSpeed } from "@/components/icons";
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
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      {/* Top Header & 3-Tab Navigation */}
      <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface-container-low transition-colors duration-state-change ease-state-change">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2 font-headline text-[20px] leading-[28px] font-bold tracking-[-0.02em] text-on-surface hover:text-primary transition-colors duration-state-change ease-state-change"
            >
              <span
                className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-primary/15 text-primary border border-primary/30"
                aria-hidden="true"
              >
                <IconRadio className="h-4 w-4" />
              </span>
              <span>bassnyamendutmendut</span>
            </Link>
            <span
              role="status"
              className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant text-on-surface-variant font-mono text-[11px] font-medium tabular-nums"
            >
              {versionLabel}
            </span>
            <span
              role="status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono text-[11px] font-medium uppercase tracking-[0.04em] ${statusBadge.badgeClass}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${statusBadge.dotClass} ${
                  statusBadge.pulse ? "status-dot-pulse" : ""
                }`}
                aria-hidden="true"
              />
              <span>{statusBadge.label}</span>
            </span>
            <span
              role="status"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container border border-outline-variant text-on-surface-variant font-mono text-[11px] font-medium"
            >
              <IconLock className="h-3 w-3" />
              <span>Private</span>
            </span>
          </div>

          <nav
            aria-label="Navigasi utama"
            className="flex flex-wrap items-center gap-2"
          >
            <ThemeToggle />
            <div className="inline-flex items-center p-1 rounded-md bg-surface-container border border-outline-variant gap-1">
              <Link
                href="/"
                aria-current="page"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-primary text-on-primary font-body font-semibold text-[11px] tracking-[0.02em]"
              >
                <span>Dashboard</span>
              </Link>
              <Link
                href="/performance"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-on-surface-variant hover:text-on-surface font-body text-[11px] font-medium tracking-[0.02em] transition-colors duration-state-change ease-state-change"
              >
                <IconSpeed className="h-3.5 w-3.5" />
                <span>Performance</span>
              </Link>
              <Link
                href="/admin"
                aria-label="Admin Workspace"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-on-surface-variant hover:text-on-surface font-body text-[11px] font-medium tracking-[0.02em] transition-colors duration-state-change ease-state-change"
              >
                <IconAdmin className="h-3.5 w-3.5" />
                <span>Admin</span>
              </Link>
            </div>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-6 pb-36 sm:pb-24 flex flex-col gap-6">
        <PublicHealthDashboard
          data={statusData}
          loading={statusLoading}
          error={statusError}
          onRefresh={() => void handleRefreshStatus()}
          explorerSlot={<PublicMusicExplorer />}
        />
      </main>

      <footer className="border-t border-outline-variant py-3">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 font-mono text-[11px] text-on-surface-variant">
          <span>bassnyamendutmendut {versionLabel}</span>
          <span>Zero-proxy direct CDN playback &amp; read-only telemetry</span>
        </div>
      </footer>
    </div>
  );
}
