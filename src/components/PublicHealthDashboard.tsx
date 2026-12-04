"use client";

import { useState } from "react";
import { AccountPoolHealth } from "./AccountPoolHealth";
import { formatLatency } from "./health-utils";
import {
  IconActivity,
  IconAlertCircle,
  IconArchive,
  IconMusic,
  IconRadio,
  IconRoute,
  IconServer,
  IconZap,
} from "./icons";
import { TidalPipelineDiagram } from "./TidalPipelineDiagram";
import type {
  DedicatedRouteHealthStatus,
  PublicStatusResponse,
} from "./types";

interface PublicHealthDashboardProps {
  data: PublicStatusResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

function getRouteBadgeMeta(
  status: DedicatedRouteHealthStatus | undefined,
  loading: boolean
): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  if (loading && !status) {
    return {
      label: "Checking",
      badgeClass:
        "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
      dotClass: "bg-zinc-400",
    };
  }
  switch (status) {
    case "healthy":
      return {
        label: "Healthy",
        badgeClass:
          "status-pill-gradient-ok bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
        dotClass: "status-dot status-dot-ok bg-emerald-400",
      };
    case "degraded":
      return {
        label: "Degraded",
        badgeClass:
          "status-pill-gradient-warn bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
        dotClass: "status-dot status-dot-warn bg-amber-400",
      };
    case "offline":
    default:
      return {
        label: "Offline",
        badgeClass:
          "status-pill-gradient-err bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
        dotClass: "status-dot status-dot-err bg-rose-400",
      };
  }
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

  const tidalRouteStatus: DedicatedRouteHealthStatus | undefined = !data
    ? undefined
    : data.system.status === "operational"
      ? "healthy"
      : data.system.status === "degraded"
        ? "degraded"
        : "offline";

  const neteaseRoute = data?.dedicatedRoutes?.netease;
  const archiveRoute = data?.dedicatedRoutes?.archive;

  const dedicatedLaneCards = [
    {
      id: "tidal",
      lane: "Lane 1 · Primary",
      name: "Tidal Account Pool",
      accentBar: "lane-accent-tidal",
      barGrad: "var(--grad-tidal)",
      icon: <IconRadio className="h-4 w-4 text-cyan-500" />,
      status: tidalRouteStatus,
      latencyMs:
        data && totalAccounts > 0 ? data.summary.avgLatencyMs : undefined,
      modeLabel: `${healthyCount}/${totalAccounts} slots`,
      detail: healthySubtext,
    },
    {
      id: "netease",
      lane: "Lane 2 · Dedicated",
      name: "NetEase Non-VIP",
      accentBar: "lane-accent-netease",
      barGrad: "var(--grad-netease)",
      icon: <IconMusic className="h-4 w-4 text-orange-500" />,
      status: neteaseRoute?.status,
      latencyMs: neteaseRoute?.latencyMs,
      modeLabel: neteaseRoute
        ? neteaseRoute.mode === "custom-api"
          ? "Custom API"
          : "Direct Client"
        : "Probing",
      detail:
        neteaseRoute?.detail ||
        (loading
          ? "Probing NetEase Non-VIP lane..."
          : "Dedicated NetEase probe unavailable"),
    },
    {
      id: "archive",
      lane: "Lane 3 · Dedicated",
      name: "Internet Archive",
      accentBar: "lane-accent-archive",
      barGrad: "var(--grad-archive)",
      icon: <IconArchive className="h-4 w-4 text-emerald-500" />,
      status: archiveRoute?.status,
      latencyMs: archiveRoute?.latencyMs,
      modeLabel: "Archive.org Direct",
      detail:
        archiveRoute?.detail ||
        (loading
          ? "Probing Internet Archive lane..."
          : "Dedicated Archive probe unavailable"),
    },
  ];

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
          <div className="bento-card bento-accent-tidal p-4 pt-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Healthy Accounts
              </span>
              <IconServer className="h-4 w-4 text-cyan-500" />
            </div>
            <div className="text-gradient-tidal mt-2 font-mono text-xl font-semibold tabular-nums tracking-tight">
              {data ? `${healthyCount} / ${totalAccounts} Aktif` : "--"}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {healthySubtext}
            </p>
          </div>

          <div className="bento-card bento-accent-sky p-4 pt-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Avg API Latency
              </span>
              <IconActivity className="h-4 w-4 text-sky-500" />
            </div>
            <div className="text-gradient-brand mt-2 font-mono text-xl font-semibold tabular-nums tracking-tight">
              {avgLatencyValue}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Edge region {data?.system.region ?? "sin1"} (
              {data?.pipeline.timeoutMs ?? 4000}ms cap)
            </p>
          </div>

          <div className="bento-card bento-accent-warm p-4 pt-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Routing Strategy
              </span>
              <IconRoute className="h-4 w-4 text-orange-500" />
            </div>
            <div className="mt-2 text-base font-semibold tracking-tight text-[var(--text-primary)] sm:text-lg">
              1 Unified Manifest
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Tidal Round-Robin + NetEase Non-VIP &amp; Archive
            </p>
          </div>

          <div className="bento-card bento-accent-emerald p-4 pt-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Stream Mode
              </span>
              <IconZap className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-gradient-archive mt-2 text-base font-semibold tracking-tight sm:text-lg">
              Direct CDN / Zero-Proxy
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              0 Byte Vercel Proxy, stateless
            </p>
          </div>
        </div>
      </section>

      {/* Dedicated Route Health Summary (Tidal, NetEase, Internet Archive) */}
      <section aria-label="Dedicated lane health summary">
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {dedicatedLaneCards.map((card) => {
            const badge = getRouteBadgeMeta(card.status, loading);
            const latencyPct =
              card.latencyMs && card.latencyMs > 0
                ? Math.min(100, Math.round((card.latencyMs / 1000) * 100))
                : 0;
            return (
              <div
                key={card.id}
                className="card relative overflow-hidden p-4 pt-5"
              >
                <div
                  aria-hidden="true"
                  className={`lane-accent-bar ${card.accentBar} absolute inset-x-0 top-0`}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                      {card.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {card.lane}
                      </div>
                      <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {card.name}
                      </h3>
                    </div>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${badge.badgeClass}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`}
                      aria-hidden="true"
                    />
                    <span>{badge.label}</span>
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {card.modeLabel}
                  </span>
                  <span className="tabular-nums font-medium text-[var(--text-primary)]">
                    {formatLatency(card.latencyMs)}
                  </span>
                </div>

                <div
                  className="latency-bar mt-2"
                  role="img"
                  aria-label={`Latensi ${card.name}: ${formatLatency(card.latencyMs)}`}
                >
                  <div
                    className="latency-bar-fill"
                    style={{
                      width: `${latencyPct}%`,
                      background: card.barGrad,
                    }}
                  />
                </div>

                <p className="mt-2 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {card.detail}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Multi-Lane Direct Pipeline Visualizer */}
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
