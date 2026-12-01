"use client";

import { useState } from "react";
import { AccountPoolHealth } from "./AccountPoolHealth";
import { formatLatency } from "./health-utils";
import {
  IconActivity,
  IconAlertCircle,
  IconRoute,
  IconServer,
  IconZap,
} from "./icons";
import { TidalPipelineDiagram } from "./TidalPipelineDiagram";
import type { PublicStatusResponse } from "./types";

interface PublicHealthDashboardProps {
  data: PublicStatusResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function PublicHealthDashboard({
  data,
  loading,
  error,
  onRefresh,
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
      ? "No accounts configured"
      : accountBreakdownParts.length > 0
        ? `Bypassed: ${accountBreakdownParts.join(", ")}`
        : "All pool slots operational";

  const avgLatencyValue =
    data && totalAccounts > 0 && data.summary.avgLatencyMs > 0
      ? formatLatency(data.summary.avgLatencyMs)
      : "--";

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-4 py-3 text-sm text-[var(--status-err-text)]"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Overview Stats Cards */}
      <section aria-label="System overview metrics">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="noir-panel rounded-xl border border-[var(--border-hairline)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Healthy Accounts
              </span>
              <IconServer className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-mono text-xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
              {data ? `${healthyCount} / ${totalAccounts} Aktif` : "--"}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {healthySubtext}
            </p>
          </div>

          <div className="noir-panel rounded-xl border border-[var(--border-hairline)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Avg API Latency
              </span>
              <IconActivity className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2 font-mono text-xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
              {avgLatencyValue}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Edge region {data?.system.region ?? "sin1"} ({data?.pipeline.timeoutMs ?? 4000}ms cap)
            </p>
          </div>

          <div className="noir-panel rounded-xl border border-[var(--border-hairline)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Routing Strategy
              </span>
              <IconRoute className="h-4 w-4 text-[var(--text-secondary)]" />
            </div>
            <div className="mt-2 text-base font-semibold tracking-tight text-[var(--text-primary)] sm:text-lg">
              Round-Robin + Failover
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Automatic 4s abort &amp; 429 bypass
            </p>
            {data?.upstreams && (
              <p className="mt-1.5 font-mono text-[11px] text-[var(--text-primary)]">
                Fallback Upstreams: {data.upstreams.healthy}/{data.upstreams.enabled} Aktif
              </p>
            )}
          </div>

          <div className="noir-panel rounded-xl border border-[var(--border-hairline)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Stream Mode
              </span>
              <IconZap className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-base font-semibold tracking-tight text-[var(--text-primary)] sm:text-lg">
              Direct CDN / Zero-Proxy
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-md border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--status-ok-text)]">
                Best Available (Hi-Res -&gt; Lossless -&gt; AAC)
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              0 Byte Vercel Proxy, stateless
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Multi-Account Tidal Pipeline Visualizer */}
      <TidalPipelineDiagram
        data={data}
        loading={loading}
        selectedSlot={selectedSlot}
        onSelectSlot={setSelectedSlot}
      />

      {/* Public Account Pool Health Grid */}
      <AccountPoolHealth
        data={data}
        loading={loading}
        selectedSlot={selectedSlot}
        onSelectSlot={setSelectedSlot}
        onRefresh={onRefresh}
      />
    </div>
  );
}
