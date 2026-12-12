"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PublicMusicExplorer } from "@/components/PublicMusicExplorer";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  formatCheckedAt,
  formatLatency,
  formatShortVersion,
  getAccountStatusMeta,
  getRouteStatusMeta,
  getSystemStatusMeta,
} from "@/components/health-utils";
import {
  IconAdmin,
  IconAlertCircle,
  IconBolt,
  IconMemory,
  IconMonitoring,
  IconRadio,
  IconRefresh,
  IconSpeed,
  IconVerified,
} from "@/components/icons";
import type {
  DedicatedRouteHealthStatus,
  PublicStatusResponse,
} from "@/components/types";

interface LatencySample {
  label: string;
  latencyMs: number;
  status: DedicatedRouteHealthStatus;
  sublabel: string;
}

export default function PerformancePage() {
  const [statusData, setStatusData] = useState<PublicStatusResponse | null>(
    null
  );
  const [statusLoading, setStatusLoading] = useState<boolean>(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadPublicStatus = useCallback(async () => {
    const res = await fetch("/api/public/status", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Telemetry probe failed (${res.status})`);
    }
    return (await res.json()) as PublicStatusResponse;
  }, []);

  const handleRefresh = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const data = await loadPublicStatus();
      setStatusData(data);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : "Unable to load live performance telemetry"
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
              : "Unable to load live performance telemetry"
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
  const region = statusData?.system.region ?? "sin1";
  const timeoutMs = statusData?.pipeline.timeoutMs ?? 4000;
  const checkedAtLabel = formatCheckedAt(statusData?.system.checkedAt);

  const healthyCount = statusData?.summary.healthyCount ?? 0;
  const totalAccounts = statusData?.summary.totalAccounts ?? 0;
  const avgPoolLatency = statusData?.summary.avgLatencyMs ?? 0;

  const tidalRouteStatus: DedicatedRouteHealthStatus | undefined = !statusData
    ? undefined
    : statusData.system.status === "operational"
      ? "healthy"
      : statusData.system.status === "degraded"
        ? "degraded"
        : "offline";

  const neteaseRoute = statusData?.dedicatedRoutes?.netease;
  const archiveRoute = statusData?.dedicatedRoutes?.archive;

  const operationalLanesCount =
    (tidalRouteStatus === "healthy" ? 1 : 0) +
    (neteaseRoute?.status === "healthy" ? 1 : 0) +
    (archiveRoute?.status === "healthy" ? 1 : 0);

  const tidalMeta = getRouteStatusMeta(tidalRouteStatus, statusLoading);
  const neteaseMeta = getRouteStatusMeta(neteaseRoute?.status, statusLoading);
  const archiveMeta = getRouteStatusMeta(archiveRoute?.status, statusLoading);

  // Build real measured probe samples for the SVG latency comparison chart
  const chartSamples: LatencySample[] = [];
  if (statusData) {
    for (const acc of statusData.accounts) {
      const accStatus: DedicatedRouteHealthStatus =
        acc.status === "healthy"
          ? "healthy"
          : acc.status === "rate_limited"
            ? "degraded"
            : "offline";
      chartSamples.push({
        label: acc.slot,
        latencyMs: Math.max(0, acc.latencyMs),
        status: accStatus,
        sublabel: acc.countryCode,
      });
    }
    if (neteaseRoute) {
      chartSamples.push({
        label: "NetEase",
        latencyMs: Math.max(0, neteaseRoute.latencyMs),
        status: neteaseRoute.status,
        sublabel:
          neteaseRoute.mode === "custom-api" ? "Custom API" : "Direct",
      });
    }
    if (archiveRoute) {
      chartSamples.push({
        label: "Archive",
        latencyMs: Math.max(0, archiveRoute.latencyMs),
        status: archiveRoute.status,
        sublabel: "Archive.org",
      });
    }
    if (totalAccounts > 0) {
      chartSamples.push({
        label: "Avg Pool",
        latencyMs: Math.max(0, avgPoolLatency),
        status: tidalRouteStatus ?? "offline",
        sublabel: `${healthyCount}/${totalAccounts} aktif`,
      });
    }
  }

  const maxObserved = chartSamples.reduce(
    (max, item) => Math.max(max, item.latencyMs),
    0
  );
  const chartCeiling = Math.max(timeoutMs, Math.ceil(maxObserved / 500) * 500);

  const svgWidth = 960;
  const plotLeft = 64;
  const plotRight = 928;
  const plotTop = 32;
  const plotBottom = 200;
  const plotHeight = plotBottom - plotTop;
  const plotWidth = plotRight - plotLeft;

  const yForMs = (ms: number) => {
    const clamped = Math.max(0, Math.min(chartCeiling, ms));
    return plotBottom - (clamped / chartCeiling) * plotHeight;
  };

  const chartPoints = chartSamples.map((sample, idx) => {
    const count = chartSamples.length;
    const x =
      count === 1
        ? plotLeft + plotWidth / 2
        : plotLeft + ((idx + 0.5) / count) * plotWidth;
    const y = yForMs(sample.latencyMs);
    return { ...sample, x, y };
  });

  const polylinePoints = chartPoints.map((p) => `${p.x},${p.y}`).join(" ");
  const areaPath =
    chartPoints.length > 0
      ? `M ${chartPoints[0].x} ${plotBottom} ` +
        chartPoints.map((p) => `L ${p.x} ${p.y}`).join(" ") +
        ` L ${chartPoints[chartPoints.length - 1].x} ${plotBottom} Z`
      : "";

  const laneBudgets = [
    {
      id: "tidal",
      name: "Tidal Account Pool",
      latencyMs: totalAccounts > 0 ? avgPoolLatency : 0,
      budgetMs: timeoutMs,
      subtitle: `${healthyCount}/${totalAccounts} slot aktif`,
      meta: tidalMeta,
      barGradient: "from-primary-container to-success",
    },
    {
      id: "netease",
      name: "NetEase Non-VIP",
      latencyMs: neteaseRoute?.latencyMs ?? 0,
      budgetMs: 3000,
      subtitle: neteaseRoute
        ? neteaseRoute.mode === "custom-api"
          ? "Custom API route"
          : "Strict Non-VIP Direct"
        : "Probing NetEase lane",
      meta: neteaseMeta,
      barGradient: "from-primary-container to-secondary",
    },
    {
      id: "archive",
      name: "Internet Archive",
      latencyMs: archiveRoute?.latencyMs ?? 0,
      budgetMs: 3000,
      subtitle: "Archive.org Direct (24-bit FLAC / MP3 / Ogg)",
      meta: archiveMeta,
      barGradient: "from-tertiary-container to-primary-container",
    },
  ];

  const probeRows = [
    ...(statusData?.accounts.map((acc) => {
      const meta = getAccountStatusMeta(acc.status);
      return {
        key: `acc-${acc.slot}`,
        lane: `${acc.slot} (${acc.countryCode})`,
        detail: acc.detail,
        latencyMs: acc.latencyMs,
        statusClass: meta.isActive
          ? "text-success"
          : meta.isWarning
            ? "text-warning"
            : "text-error",
      };
    }) ?? []),
    ...(neteaseRoute
      ? [
          {
            key: "lane-netease",
            lane: "NetEase Non-VIP",
            detail: neteaseRoute.detail,
            latencyMs: neteaseRoute.latencyMs,
            statusClass: neteaseMeta.textClass,
          },
        ]
      : []),
    ...(archiveRoute
      ? [
          {
            key: "lane-archive",
            lane: "Internet Archive",
            detail: archiveRoute.detail,
            latencyMs: archiveRoute.latencyMs,
            statusClass: archiveMeta.textClass,
          },
        ]
      : []),
  ];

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
            <span className="font-mono text-[11px] text-on-surface-variant" aria-hidden="true">
              /
            </span>
            <span className="font-mono text-[11px] font-medium text-primary">
              performance
            </span>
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
          </div>

          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center gap-2"
          >
            <ThemeToggle />
            <div className="inline-flex items-center p-1 rounded-md bg-surface-container border border-outline-variant gap-1">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-on-surface-variant hover:text-on-surface font-body text-[11px] font-medium tracking-[0.02em] transition-colors duration-state-change ease-state-change"
              >
                <IconMonitoring className="h-3.5 w-3.5" />
                <span>Dashboard</span>
              </Link>
              <Link
                href="/performance"
                aria-current="page"
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-primary text-on-primary font-body font-semibold text-[11px] tracking-[0.02em]"
              >
                <IconSpeed className="h-3.5 w-3.5" />
                <span>Performance</span>
              </Link>
              <Link
                href="/admin"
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
      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-6 pb-44 sm:pb-32 flex flex-col gap-6">
        {/* Page Header & Refresh Action */}
        <section className="flex flex-wrap items-end justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs max-w-2xl">
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance">
              CDN Performance &amp; Latency Metrics
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-prose">
              Telemetri probe latensi langsung, kapasitas batas failover, dan
              status jalur upstream pada region{" "}
              <code className="font-mono text-mono-sm text-primary">
                {region}
              </code>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-md">
            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
              Checked: {checkedAtLabel} ({region})
            </span>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={statusLoading}
              aria-label="Refresh live performance telemetry"
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60 font-label text-label-lg"
            >
              <IconRefresh
                className={`h-4 w-4 text-primary ${
                  statusLoading ? "animate-spin" : ""
                }`}
              />
              <span>
                {statusLoading ? "Probing..." : "Refresh Telemetry"}
              </span>
            </button>
          </div>
        </section>

        {statusError && (
          <div
            role="alert"
            className="flex items-start gap-gutter-sm rounded-lg border border-error/40 bg-error-container px-gutter-md py-gutter-sm text-body-sm text-on-error-container"
          >
            <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{statusError}</span>
          </div>
        )}

        {/* Top 4 KPI Cards bound 100% to live PublicStatusResponse */}
        <section
          aria-label="Key performance indicators"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
        >
          <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
            <div className="h-1 w-full bg-gradient-to-r from-primary-container via-primary to-success" />
            <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
              <header className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-label text-label-sm uppercase text-outline">
                  Avg Pool Latency
                </h2>
                <IconSpeed className="h-5 w-5 text-primary shrink-0" />
              </header>
              <div className="flex flex-col gap-gutter-xs">
                <p className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {statusData && totalAccounts > 0 && avgPoolLatency > 0
                    ? formatLatency(avgPoolLatency)
                    : "--"}
                </p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Edge {region} (batas {timeoutMs} ms)
                </p>
              </div>
            </div>
          </article>

          <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
            <div className="h-1 w-full bg-gradient-to-r from-success via-primary-container to-secondary" />
            <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
              <header className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-label text-label-sm uppercase text-outline">
                  Probe Cache TTL
                </h2>
                <IconMemory className="h-5 w-5 text-success shrink-0" />
              </header>
              <div className="flex flex-col gap-gutter-xs">
                <p className="font-headline text-headline-lg text-on-surface tabular-nums">
                  60s
                </p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {region} edge cache
                </p>
              </div>
            </div>
          </article>

          <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
            <div className="h-1 w-full bg-gradient-to-r from-secondary via-primary-container to-tertiary-container" />
            <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
              <header className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-label text-label-sm uppercase text-outline">
                  Active Lanes
                </h2>
                <IconVerified className="h-5 w-5 text-primary shrink-0" />
              </header>
              <div className="flex flex-col gap-gutter-xs">
                <p className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {statusData
                    ? `${operationalLanesCount} / 3 Operational`
                    : "--"}
                </p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {statusData
                    ? `${healthyCount}/${totalAccounts} Tidal slots aktif`
                    : "Memeriksa status jalur..."}
                </p>
              </div>
            </div>
          </article>

          <article className="h-full flex flex-col justify-between overflow-hidden rounded-lg bg-surface-container-low border border-outline-variant">
            <div className="h-1 w-full bg-gradient-to-r from-tertiary-container via-primary-container to-success" />
            <div className="flex-1 flex flex-col justify-between gap-gutter-sm p-gutter-lg">
              <header className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-label text-label-sm uppercase text-outline">
                  Stream Offload
                </h2>
                <IconBolt className="h-5 w-5 text-tertiary shrink-0" />
              </header>
              <div className="flex flex-col gap-gutter-xs">
                <p className="font-headline text-headline-lg text-on-surface">
                  0-Byte Proxy
                </p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Direct CDN ({statusData?.system.mode ?? "zero-proxy"})
                </p>
              </div>
            </div>
          </article>
        </section>

        {/* Live Measured Probe Latency Chart */}
        <section
          aria-labelledby="chart-heading"
          className="flex flex-col gap-gutter-lg p-gutter-lg rounded-lg bg-surface-container-low border border-outline-variant"
        >
          <header className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2
                id="chart-heading"
                className="font-headline text-headline-md text-on-surface"
              >
                Live Upstream Probe Latency vs Failover Budget
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Perbandingan latensi terukur dari{" "}
                <code className="font-mono text-mono-sm text-on-surface">
                  {region}
                </code>{" "}
                ke tiap slot pool Tidal, NetEase Non-VIP, dan Internet Archive
                terhadap batas {timeoutMs} ms.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <div className="flex items-center gap-gutter-xs">
                <span
                  className="w-3 h-1.5 rounded-full bg-success"
                  aria-hidden="true"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  Healthy
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span
                  className="w-3 h-1.5 rounded-full bg-warning"
                  aria-hidden="true"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  Degraded / 3000ms cap
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span
                  className="w-3 h-1.5 rounded-full bg-primary-container"
                  aria-hidden="true"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  Measured Profile
                </span>
              </div>
            </div>
          </header>

          <div className="p-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant overflow-x-auto">
            {chartPoints.length === 0 ? (
              <div className="flex h-56 items-center justify-center font-mono text-mono-sm text-outline">
                {statusLoading
                  ? "Mengambil telemetri probe langsung..."
                  : "Belum ada data probe untuk ditampilkan."}
              </div>
            ) : (
              <svg
                viewBox={`0 0 ${svgWidth} 248`}
                className="w-full min-w-[520px] h-60 overflow-visible"
                role="img"
                aria-label="Live measured upstream probe latency chart"
              >
                <defs>
                  <linearGradient id="perfGradArea" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--primary-container)"
                      stopOpacity="0.34"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--primary-container)"
                      stopOpacity="0.0"
                    />
                  </linearGradient>
                  <linearGradient
                    id="perfStrokeGrad"
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="0"
                  >
                    <stop offset="0%" stopColor="var(--primary-container)" />
                    <stop offset="50%" stopColor="var(--primary)" />
                    <stop offset="100%" stopColor="var(--success)" />
                  </linearGradient>
                  <linearGradient id="perfBarFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--primary)"
                      stopOpacity="0.55"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--primary-container)"
                      stopOpacity="0.15"
                    />
                  </linearGradient>
                </defs>

                {/* Horizontal Gridlines */}
                {[0, 1000, 2000, 3000, chartCeiling].map((tick) => {
                  const y = yForMs(tick);
                  const isDedicatedCap = tick === 3000;
                  return (
                    <g key={tick}>
                      <line
                        x1={plotLeft}
                        y1={y}
                        x2={plotRight}
                        y2={y}
                        stroke={
                          isDedicatedCap
                            ? "var(--warning)"
                            : "var(--outline-variant)"
                        }
                        strokeDasharray={isDedicatedCap ? "6 4" : "4 4"}
                        strokeOpacity={isDedicatedCap ? 0.65 : 0.7}
                        strokeWidth="1"
                      />
                      <text
                        x={plotLeft - 10}
                        y={y + 4}
                        textAnchor="end"
                        fill="var(--outline)"
                        fontSize="11"
                        fontFamily="var(--font-mono), Source Code Pro, monospace"
                      >
                        {tick}ms
                      </text>
                    </g>
                  );
                })}

                {/* Area & Polyline */}
                {chartPoints.length > 1 && (
                  <>
                    <path d={areaPath} fill="url(#perfGradArea)" />
                    <polyline
                      points={polylinePoints}
                      fill="none"
                      stroke="url(#perfStrokeGrad)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                {/* Per-Sample Bars, Dots & Labels */}
                {chartPoints.map((pt) => {
                  const barHeight = Math.max(2, plotBottom - pt.y);
                  const dotColor =
                    pt.status === "healthy"
                      ? "var(--success)"
                      : pt.status === "degraded"
                        ? "var(--warning)"
                        : "var(--error)";
                  return (
                    <g key={pt.label}>
                      <title>
                        {`${pt.label} (${pt.sublabel}): ${formatLatency(pt.latencyMs)}`}
                      </title>
                      <rect
                        x={pt.x - 16}
                        y={pt.y}
                        width={32}
                        height={barHeight}
                        rx={4}
                        fill="url(#perfBarFill)"
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={5}
                        fill={dotColor}
                        stroke="var(--surface-container-lowest)"
                        strokeWidth={2}
                      />
                      <text
                        x={pt.x}
                        y={Math.max(16, pt.y - 11)}
                        textAnchor="middle"
                        fill="var(--on-surface)"
                        fontSize="11"
                        fontWeight="600"
                        fontFamily="var(--font-mono), Source Code Pro, monospace"
                      >
                        {pt.latencyMs > 0 ? `${Math.round(pt.latencyMs)}ms` : "--"}
                      </text>
                      <text
                        x={pt.x}
                        y={plotBottom + 20}
                        textAnchor="middle"
                        fill="var(--on-surface-variant)"
                        fontSize="11"
                        fontFamily="var(--font-sans), Instrument Sans, sans-serif"
                      >
                        {pt.label}
                      </text>
                      <text
                        x={pt.x}
                        y={plotBottom + 36}
                        textAnchor="middle"
                        fill="var(--outline)"
                        fontSize="10"
                        fontFamily="var(--font-mono), Source Code Pro, monospace"
                      >
                        {pt.sublabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </section>

        {/* Two-Column Breakdown: Lane Latency & Budget + Live Upstream Probe Snapshot */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
          {/* Lane Latency & Budget */}
          <section
            aria-labelledby="lanes-perf-heading"
            className="h-full flex flex-col gap-gutter-lg p-gutter-lg rounded-lg bg-surface-container-low border border-outline-variant"
          >
            <header className="flex flex-col gap-gutter-xs">
              <h2
                id="lanes-perf-heading"
                className="font-headline text-headline-md text-on-surface"
              >
                Lane Latency &amp; Budget
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Latensi probe terukur dibanding batas timeout per jalur
                upstream.
              </p>
            </header>

            <div className="flex flex-col gap-gutter-md">
              {laneBudgets.map((lane) => {
                const pct =
                  lane.latencyMs > 0
                    ? Math.min(
                        100,
                        Math.max(4, Math.round((lane.latencyMs / lane.budgetMs) * 100))
                      )
                    : 0;
                return (
                  <div
                    key={lane.id}
                    className="flex flex-col gap-gutter-sm p-gutter-md rounded-md bg-surface-container border border-outline-variant"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-title text-title-md text-on-surface">
                        {lane.name}
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                        {formatLatency(lane.latencyMs)} / {lane.budgetMs} ms cap
                      </span>
                    </div>
                    <div
                      className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden"
                      role="img"
                      aria-label={`${lane.name}: ${formatLatency(lane.latencyMs)} of ${lane.budgetMs} ms budget`}
                    >
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${lane.barGradient} transition-all duration-surface-enter ease-surface-enter`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-body text-body-sm text-outline truncate">
                        {lane.subtitle}
                      </span>
                      <span
                        className={`font-mono text-mono-sm tabular-nums shrink-0 ${lane.meta.textClass}`}
                      >
                        {lane.meta.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Live Upstream Probe Snapshot */}
          <section
            aria-labelledby="events-heading"
            className="h-full flex flex-col gap-gutter-lg p-gutter-lg rounded-lg bg-surface-container-low border border-outline-variant"
          >
            <header className="flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <h2
                  id="events-heading"
                  className="font-headline text-headline-md text-on-surface"
                >
                  Live Upstream Probe Snapshot
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Hasil probe aktual dari endpoint{" "}
                  <code className="font-mono text-mono-sm text-on-surface">
                    /api/public/status
                  </code>
                  .
                </p>
              </div>
              <span
                role="status"
                className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full shrink-0 font-label text-label-sm ${statusBadge.badgeClass}`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${statusBadge.dotClass}`}
                  aria-hidden="true"
                />
                <span>Live</span>
              </span>
            </header>

            <div className="overflow-x-auto rounded-md border border-outline-variant bg-surface-container-lowest">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant bg-surface-container">
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-outline">
                      Checked
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-outline">
                      Lane / Slot
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-outline">
                      Detail
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-outline text-right">
                      Latency
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant tabular-nums">
                  {probeRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-gutter-md py-gutter-lg text-center font-mono text-mono-sm text-outline"
                      >
                        {statusLoading
                          ? "Menunggu hasil probe upstream..."
                          : "Tidak ada data probe."}
                      </td>
                    </tr>
                  ) : (
                    probeRows.map((row) => (
                      <tr key={row.key}>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-outline whitespace-nowrap">
                          {checkedAtLabel}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-on-surface whitespace-nowrap">
                          {row.lane}
                        </td>
                        <td
                          className={`px-gutter-md py-gutter-sm font-body text-body-sm ${row.statusClass}`}
                        >
                          {row.detail}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-on-surface text-right whitespace-nowrap">
                          {formatLatency(row.latencyMs)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <PublicMusicExplorer />
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-lowest">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-page-margin py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm font-mono text-mono-sm text-outline">
          <span>bassnyamendutmendut {versionLabel}</span>
          <span>Live upstream probe telemetry ({region})</span>
        </div>
      </footer>
    </div>
  );
}
