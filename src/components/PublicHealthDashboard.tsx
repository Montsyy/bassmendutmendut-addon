"use client";

import { useState, type ReactNode } from "react";
import { AccountPoolHealth } from "./AccountPoolHealth";
import { formatLatency } from "./health-utils";
import { IconAlertCircle } from "./icons";
import { TidalPipelineDiagram } from "./TidalPipelineDiagram";
import type { PublicStatusResponse } from "./types";

interface PublicHealthDashboardProps {
  data: PublicStatusResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  explorerSlot?: ReactNode;
}

export function PublicHealthDashboard({
  data,
  loading,
  error,
  onRefresh,
  explorerSlot,
}: PublicHealthDashboardProps) {
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);

  const healthyCount = data?.summary.healthyCount ?? 0;
  const totalAccounts = data?.summary.totalAccounts ?? 0;
  const rateLimitedCount = data?.summary.rateLimitedCount ?? 0;
  const expiredCount = data?.summary.expiredCount ?? 0;
  const errorCount = data?.summary.errorCount ?? 0;

  const accountBreakdownParts: string[] = [];
  if (rateLimitedCount > 0) accountBreakdownParts.push(`${rateLimitedCount} 429`);
  if (expiredCount > 0) accountBreakdownParts.push(`${expiredCount} expired`);
  if (errorCount > 0) accountBreakdownParts.push(`${errorCount} error`);

  const healthySubtext = !data
    ? "Probing Tidal pool..."
    : totalAccounts === 0
      ? "Belum ada akun"
      : accountBreakdownParts.length > 0
        ? `Bypass: ${accountBreakdownParts.join(", ")}`
        : "Semua slot aktif";

  const avgLatencyValue =
    data && totalAccounts > 0 && data.summary.avgLatencyMs > 0
      ? formatLatency(data.summary.avgLatencyMs)
      : "--";

  const timeoutMs = data?.pipeline.timeoutMs ?? 4000;

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-error bg-error-container px-4 py-3 text-[13px] text-on-error-container"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Asymmetric 12-Column Cockpit Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-6 items-start">
        {/* LEFT PRIMARY COLUMN: Web Player Studio + Multi-Lane Direct Pipeline */}
        <div className="flex flex-col gap-6 min-w-0">
          {explorerSlot}

          <TidalPipelineDiagram
            data={data}
            loading={loading}
            selectedSlot={selectedSlot}
            onSelectSlot={setSelectedSlot}
          />
        </div>

        {/* RIGHT TELEMETRY RAIL: 2x2 Glanceable KPIs + Account Pool Health */}
        <aside className="flex flex-col gap-6 min-w-0">
          <section aria-label="Metrik Utama" className="grid grid-cols-2 gap-3">
            <article className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-on-surface-variant">
                Healthy Pool
              </span>
              <span className="font-headline text-[20px] leading-[28px] font-bold tracking-[-0.02em] tabular-nums text-success">
                {healthyCount} / {totalAccounts}
              </span>
              <span className="font-body text-[11px] text-on-surface-variant">
                {healthySubtext}
              </span>
            </article>

            <article className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-on-surface-variant">
                Avg Latency
              </span>
              <span className="font-headline text-[20px] leading-[28px] font-bold tracking-[-0.02em] tabular-nums text-on-surface">
                {avgLatencyValue}
              </span>
              <span className="font-body text-[11px] text-on-surface-variant">
                Batas {timeoutMs} ms
              </span>
            </article>

            <article className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-on-surface-variant">
                Stream Mode
              </span>
              <span className="font-headline text-[15px] leading-[22px] font-semibold text-primary">
                Direct CDN
              </span>
              <span className="font-body text-[11px] text-on-surface-variant">
                0-Byte Proxy
              </span>
            </article>

            <article className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-on-surface-variant">
                Manifest
              </span>
              <span className="font-headline text-[15px] leading-[22px] font-semibold text-on-surface">
                Unified
              </span>
              <span className="font-body text-[11px] text-on-surface-variant">
                3 Source Lanes
              </span>
            </article>
          </section>

          <AccountPoolHealth
            data={data}
            loading={loading}
            onRefresh={onRefresh}
            selectedSlot={selectedSlot}
            onSelectSlot={setSelectedSlot}
          />
        </aside>
      </div>
    </div>
  );
}
