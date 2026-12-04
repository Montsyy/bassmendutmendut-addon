"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PublicHealthDashboard } from "@/components/PublicHealthDashboard";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getSystemStatusMeta } from "@/components/health-utils";
import { IconLock, IconShield } from "@/components/icons";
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
  const versionLabel = statusData?.version
    ? `v${statusData.version}`
    : "v5.5.0";

  return (
    <div className="min-h-screen pb-16">
      {/* Sticky Minimalist Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/85 backdrop-blur-md transition-colors duration-150">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="truncate font-mono text-sm font-semibold tracking-tight text-[var(--text-primary)] sm:text-base">
              bassnyamendutmendut
            </h1>
            <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              {versionLabel}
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
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              <IconLock className="h-3 w-3 text-[var(--text-muted)]" />
              <span>Private</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Link
              href="/admin"
              aria-label="Admin Login"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
            >
              <IconShield className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <PublicHealthDashboard
          data={statusData}
          loading={statusLoading}
          error={statusError}
          onRefresh={() => void handleRefreshStatus()}
        />
      </main>
    </div>
  );
}
