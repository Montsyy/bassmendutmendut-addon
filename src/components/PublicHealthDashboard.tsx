"use client";

import { useState } from "react";
import { AccountPoolHealth } from "./AccountPoolHealth";
import { formatLatency, getRouteStatusMeta } from "./health-utils";
import {
  IconAlertCircle,
  IconBolt,
  IconDns,
  IconRoute,
  IconSpeed,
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
  const timeoutMs = data?.pipeline.timeoutMs ?? 4000;
  const region = data?.system.region ?? "sin1";

  const accountBreakdownParts: string[] = [];
  if (rateLimitedCount > 0) accountBreakdownParts.push(`${rateLimitedCount} 429`);
  if (expiredCount > 0) accountBreakdownParts.push(`${expiredCount} expired`);
  if (errorCount > 0) accountBreakdownParts.push(`${errorCount} error`);

  const healthySubtext = !data
    ? "Memeriksa pool akun Tidal..."
    : totalAccounts === 0
      ? "Belum ada akun terkonfigurasi"
      : accountBreakdownParts.length > 0
        ? `Bypassed: ${accountBreakdownParts.join(", ")}`
        : "Semua slot pool beroperasi normal";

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
      status: tidalRouteStatus,
      latencyMs:
        data && totalAccounts > 0 ? data.summary.avgLatencyMs : undefined,
      budgetMs: timeoutMs,
      modeLabel: `${healthyCount}/${totalAccounts} slot aktif`,
      detail: healthySubtext,
      isMonoDetail: false,
    },
    {
      id: "netease",
      lane: "Lane 2 · Dedicated",
      name: "NetEase Non-VIP",
      status: neteaseRoute?.status,
      latencyMs: neteaseRoute?.latencyMs,
      budgetMs: 3000,
      modeLabel: neteaseRoute
        ? neteaseRoute.mode === "custom-api"
          ? "Custom API"
          : "Direct Client"
        : "Probing",
      detail:
        neteaseRoute?.detail ||
        (loading
          ? "Memeriksa jalur NetEase Non-VIP..."
          : "Status probe NetEase tidak tersedia"),
      isMonoDetail: true,
    },
    {
      id: "archive",
      lane: "Lane 3 · Dedicated",
      name: "Internet Archive",
      status: archiveRoute?.status,
      latencyMs: archiveRoute?.latencyMs,
      budgetMs: 3000,
      modeLabel: "Archive.org Direct",
      detail:
        archiveRoute?.detail ||
        (loading
          ? "Memeriksa jalur Internet Archive..."
          : "Status probe Archive tidak tersedia"),
      isMonoDetail: true,
    },
  ];

  return (
    <div className="flex flex-col gap-section">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-gutter-sm rounded-lg border border-error/40 bg-error-container px-gutter-md py-gutter-sm text-body-sm text-on-error-container"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Top KPI Metrics */}
      <section
        aria-label="Ringkasan metrik utama"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
      >
        <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
          <div className="h-1 w-full bg-gradient-to-r from-primary-container via-primary to-success" />
          <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-label text-label-sm uppercase text-outline">
                Healthy Accounts
              </h2>
              <IconDns className="h-5 w-5 text-primary shrink-0" />
            </header>
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-headline text-headline-lg text-on-surface tabular-nums">
                {data ? `${healthyCount} / ${totalAccounts} Aktif` : "--"}
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                {healthySubtext}
              </p>
            </div>
          </div>
        </article>

        <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
          <div className="h-1 w-full bg-gradient-to-r from-success via-primary-container to-secondary" />
          <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-label text-label-sm uppercase text-outline">
                Avg API Latency
              </h2>
              <IconSpeed className="h-5 w-5 text-primary shrink-0" />
            </header>
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-headline text-headline-lg text-on-surface tabular-nums">
                {avgLatencyValue}
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Edge region {region} (batas {timeoutMs} ms)
              </p>
            </div>
          </div>
        </article>

        <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
          <div className="h-1 w-full bg-gradient-to-r from-secondary via-primary-container to-tertiary-container" />
          <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-label text-label-sm uppercase text-outline">
                Routing Strategy
              </h2>
              <IconRoute className="h-5 w-5 text-primary shrink-0" />
            </header>
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-headline text-headline-md text-on-surface">
                1 Unified Manifest
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Tidal Round-Robin + NetEase &amp; Archive
              </p>
            </div>
          </div>
        </article>

        <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
          <div className="h-1 w-full bg-gradient-to-r from-tertiary-container via-primary-container to-success" />
          <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-label text-label-sm uppercase text-outline">
                Stream Mode
              </h2>
              <IconBolt className="h-5 w-5 text-success shrink-0" />
            </header>
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-headline text-headline-lg text-on-surface">
                Direct CDN
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                0-Byte Vercel Proxy, stateless
              </p>
            </div>
          </div>
        </article>
      </section>

      {/* Lane Status Cards */}
      <section
        aria-label="Status tiap jalur"
        className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch"
      >
        {dedicatedLaneCards.map((card) => {
          const badge = getRouteStatusMeta(card.status, loading);
          const hasLatency =
            card.latencyMs !== undefined &&
            card.latencyMs !== null &&
            card.latencyMs > 0;
          const latencyPct = hasLatency
            ? Math.min(
                100,
                Math.max(6, Math.round(((card.latencyMs ?? 0) / card.budgetMs) * 100))
              )
            : 0;
          const barFillClass = badge.active
            ? "bg-primary-container"
            : badge.offline
              ? "bg-error"
              : "bg-warning";

          return (
            <article
              key={card.id}
              className="h-full flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-lg bg-surface-container-low border border-outline-variant"
            >
              <header className="flex items-start justify-between gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <span className="font-label text-label-sm uppercase text-outline">
                    {card.lane}
                  </span>
                  <h2 className="font-title text-title-md text-on-surface truncate">
                    {card.name}
                  </h2>
                </div>
                <span
                  role="status"
                  className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full shrink-0 font-label text-label-sm ${badge.badgeClass}`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${badge.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{badge.label}</span>
                </span>
              </header>

              <div className="flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-sm text-on-surface-variant">
                    {card.modeLabel}
                  </span>
                  <span className="font-mono text-mono-md text-on-surface tabular-nums">
                    {formatLatency(card.latencyMs)}
                  </span>
                </div>
                <div
                  className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden"
                  role="img"
                  aria-label={`Latensi ${card.name}: ${formatLatency(card.latencyMs)}`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-surface-enter ease-surface-enter ${barFillClass}`}
                    style={{ width: `${latencyPct}%` }}
                  />
                </div>
                <p
                  className={`truncate text-outline ${
                    card.isMonoDetail
                      ? "font-mono text-mono-sm"
                      : "font-body text-body-sm"
                  }`}
                  title={card.detail}
                >
                  {card.detail}
                </p>
              </div>
            </article>
          );
        })}
      </section>

      {/* Multi-Lane Direct Pipeline */}
      <TidalPipelineDiagram
        data={data}
        loading={loading}
        selectedSlot={selectedSlot}
        onSelectSlot={setSelectedSlot}
      />

      {/* Account Pool Health */}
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
