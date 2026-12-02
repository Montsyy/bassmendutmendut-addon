"use client";

import { useState } from "react";
import {
  formatLatency,
  formatQualityTier,
  getAccountStatusMeta,
} from "./health-utils";
import {
  IconArchive,
  IconGlobe,
  IconMusic,
  IconRadio,
  IconRoute,
  IconServer,
  IconZap,
} from "./icons";
import type {
  DedicatedRouteHealthStatus,
  PublicAccountHealth,
  PublicStatusResponse,
} from "./types";

interface TidalPipelineDiagramProps {
  data: PublicStatusResponse | null;
  loading: boolean;
  selectedSlot: string | null;
  onSelectSlot: (slot: string | null) => void;
}

const ROW_HEIGHT = 64;
const ROW_GAP = 10;
const ROW_PITCH = ROW_HEIGHT + ROW_GAP;

function getLaneStatusMeta(
  status: DedicatedRouteHealthStatus | undefined,
  loading: boolean
): {
  label: string;
  badgeClass: string;
  dotClass: string;
  active: boolean;
  offline: boolean;
} {
  if (loading && !status) {
    return {
      label: "Checking",
      badgeClass:
        "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
      dotClass: "bg-zinc-400",
      active: false,
      offline: false,
    };
  }
  switch (status) {
    case "healthy":
      return {
        label: "Healthy",
        badgeClass:
          "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
        dotClass: "bg-emerald-400",
        active: true,
        offline: false,
      };
    case "degraded":
      return {
        label: "Degraded",
        badgeClass:
          "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)] border-[var(--status-warn-border)]",
        dotClass: "bg-amber-400",
        active: false,
        offline: false,
      };
    case "offline":
    default:
      return {
        label: "Offline",
        badgeClass:
          "bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
        dotClass: "bg-rose-400",
        active: false,
        offline: true,
      };
  }
}

function HorizontalConnector({
  active,
  offline,
}: {
  active: boolean;
  offline: boolean;
}) {
  const stroke = offline ? "#fb7185" : active ? "#34d399" : "#fbbf24";
  return (
    <div className="flex w-5 shrink-0 items-center justify-center xl:w-7">
      <svg
        viewBox="0 0 40 20"
        className="h-5 w-full overflow-visible"
        aria-hidden="true"
      >
        <line
          x1="0"
          y1="10"
          x2="34"
          y2="10"
          stroke={stroke}
          strokeOpacity={active ? 0.25 : 0.3}
          strokeWidth="2"
        />
        <line
          x1="0"
          y1="10"
          x2="34"
          y2="10"
          stroke={stroke}
          strokeWidth="2"
          strokeDasharray={active ? "6 6" : "4 4"}
          strokeOpacity={active ? 0.95 : 0.6}
          className={active ? "animate-pipeline-flow" : ""}
        />
        <path
          d="M31 6 L37 10 L31 14"
          fill="none"
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={active ? 0.95 : 0.65}
        />
      </svg>
    </div>
  );
}

function VerticalConnector({
  active,
  offline,
}: {
  active: boolean;
  offline: boolean;
}) {
  const stroke = offline ? "#fb7185" : active ? "#34d399" : "#fbbf24";
  return (
    <div className="flex h-7 items-center justify-center">
      <svg viewBox="0 0 20 28" className="h-7 w-5" aria-hidden="true">
        <line
          x1="10"
          y1="0"
          x2="10"
          y2="22"
          stroke={stroke}
          strokeOpacity={active ? 0.25 : 0.3}
          strokeWidth="2"
        />
        <line
          x1="10"
          y1="0"
          x2="10"
          y2="22"
          stroke={stroke}
          strokeWidth="2"
          strokeDasharray={active ? "5 5" : "4 4"}
          strokeOpacity={active ? 0.95 : 0.6}
          className={active ? "animate-pipeline-flow" : ""}
        />
        <path
          d="M6 19 L10 25 L14 19"
          fill="none"
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={active ? 0.95 : 0.65}
        />
      </svg>
    </div>
  );
}

export function TidalPipelineDiagram({
  data,
  loading,
  selectedSlot,
  onSelectSlot,
}: TidalPipelineDiagramProps) {
  const [hoveredSlot, setHoveredSlot] = useState<string | null>(null);

  const accounts = data?.accounts ?? [];
  const hasHealthy = (data?.summary.healthyCount ?? 0) > 0;
  const isOffline = !data || data.system.status === "offline";
  const activeSlotIndex = data?.pipeline.activeSlotIndex ?? null;

  const tidalLaneStatus: DedicatedRouteHealthStatus | undefined = !data
    ? undefined
    : data.system.status === "operational"
      ? "healthy"
      : data.system.status === "degraded"
        ? "degraded"
        : "offline";
  const tidalLaneMeta = getLaneStatusMeta(tidalLaneStatus, loading);

  const neteaseRoute = data?.dedicatedRoutes?.netease;
  const neteaseMeta = getLaneStatusMeta(neteaseRoute?.status, loading);

  const archiveRoute = data?.dedicatedRoutes?.archive;
  const archiveMeta = getLaneStatusMeta(archiveRoute?.status, loading);

  const inspectedSlotName =
    hoveredSlot ??
    selectedSlot ??
    (activeSlotIndex !== null ? accounts[activeSlotIndex]?.slot : null) ??
    accounts[0]?.slot ??
    null;

  const inspectedAccount: PublicAccountHealth | null =
    accounts.find((acc) => acc.slot === inspectedSlotName) ?? null;

  const slotCount = Math.max(accounts.length, 1);
  const svgHeight = slotCount * ROW_PITCH - ROW_GAP;
  const centerY = svgHeight / 2;

  const dedicatedLanes = [
    {
      id: "netease",
      laneLabel: "Lane 2 · Dedicated",
      title: "NetEase Non-VIP",
      meta: neteaseMeta,
      latencyMs: neteaseRoute?.latencyMs,
      modeBadge: neteaseRoute
        ? neteaseRoute.mode === "custom-api"
          ? "Custom API"
          : "Direct Client"
        : null,
      detail:
        neteaseRoute?.detail ||
        (loading
          ? "Probing NetEase Non-VIP lane..."
          : "Dedicated NetEase probe status unavailable."),
      clientSub: "Dedicated NetEase source",
      providerTitle: "NetEase Non-VIP",
      providerSub: "Strict Non-VIP filter",
      providerIcon: <IconMusic className="h-3.5 w-3.5 text-sky-400" />,
      cdnTitle: "NetEase Direct CDN",
      cdnSub: "FLAC / MP3 320kbps",
    },
    {
      id: "archive",
      laneLabel: "Lane 3 · Dedicated",
      title: "Internet Archive",
      meta: archiveMeta,
      latencyMs: archiveRoute?.latencyMs,
      modeBadge: "Public Audio",
      detail:
        archiveRoute?.detail ||
        (loading
          ? "Probing Internet Archive lane..."
          : "Dedicated Archive probe status unavailable."),
      clientSub: "Dedicated Archive source",
      providerTitle: "Internet Archive",
      providerSub: "Archive.org metadata",
      providerIcon: <IconArchive className="h-3.5 w-3.5 text-zinc-300" />,
      cdnTitle: "Archive.org Direct CDN",
      cdnSub: "24-bit FLAC / MP3 / Ogg",
    },
  ];

  return (
    <section
      aria-labelledby="pipeline-visualizer-heading"
      className="noir-panel rounded-2xl border border-[var(--border-hairline)] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="pipeline-visualizer-heading"
              className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              Multi-Lane Direct Pipeline
            </h2>
            <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {data?.system.region ?? "sin1"}
            </span>
            <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              3 Isolated Lanes
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Three clearly separated BitChord routes resolve metadata at Vercel
            Edge and stream audio directly from each upstream CDN with 0-byte
            proxy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Healthy / Active</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span>429 / Degraded</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            <span>Offline / Error</span>
          </span>
        </div>
      </div>

      {/* Lane 1 (Primary): BitChord -> Tidal Account Pool -> Tidal Direct CDN */}
      <div className="mt-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)]/45 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Lane 1 · Primary
            </span>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Tidal Account Pool
            </h3>
            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
              Round-Robin + 4s Failover
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {formatLatency(data?.summary.avgLatencyMs)}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${tidalLaneMeta.badgeClass}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${tidalLaneMeta.dotClass}`}
                aria-hidden="true"
              />
              <span>{tidalLaneMeta.label}</span>
            </span>
          </div>
        </div>

        {/* Desktop Horizontal Lane 1 */}
        <div className="mt-5 hidden lg:block">
          <div className="flex items-center">
            {/* Node 1: BitChord */}
            <div className="w-[126px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3 xl:w-[138px]">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                  <IconRadio className="h-3.5 w-3.5 text-emerald-400" />
                </span>
                <span className="text-xs font-semibold tracking-tight">
                  BitChord
                </span>
              </div>
              <p className="mt-2 font-mono text-[11px] leading-snug text-[var(--text-muted)]">
                Primary source host
              </p>
            </div>

            <HorizontalConnector active={hasHealthy} offline={isOffline} />

            {/* Node 2: Vercel Edge */}
            <div className="w-[138px] shrink-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 xl:w-[150px]">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                  <IconServer className="h-3.5 w-3.5 text-sky-400" />
                </span>
                <span className="text-xs font-semibold tracking-tight">
                  Vercel Edge ({data?.system.region ?? "sin1"})
                </span>
              </div>
              <p className="mt-2 font-mono text-[11px] leading-snug text-[var(--text-muted)]">
                Pool router &amp; MPD
              </p>
            </div>

            <HorizontalConnector active={hasHealthy} offline={isOffline} />

            {/* Node 3: Tidal Account Pool Fan-Out / Fan-In */}
            <div className="flex min-w-0 flex-1 items-center">
              <div className="w-[126px] shrink-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 xl:w-[138px]">
                <div className="flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                    <IconRoute className="h-3.5 w-3.5 text-emerald-400" />
                  </span>
                  <span className="text-xs font-semibold tracking-tight">
                    Tidal Account Pool
                  </span>
                </div>
                <p className="mt-2 font-mono text-[11px] leading-snug text-[var(--text-muted)]">
                  {accounts.length} slot{accounts.length === 1 ? "" : "s"}
                </p>
              </div>

              <svg
                viewBox={`0 0 48 ${svgHeight}`}
                style={{ height: `${svgHeight}px` }}
                className="w-6 shrink-0 xl:w-8"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {accounts.length === 0 ? (
                  <path
                    d={`M 0 ${centerY} C 24 ${centerY}, 24 ${centerY}, 48 ${centerY}`}
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                  />
                ) : (
                  accounts.map((account, idx) => {
                    const targetY = idx * ROW_PITCH + ROW_HEIGHT / 2;
                    const meta = getAccountStatusMeta(account.status);
                    const pathD = `M 0 ${centerY} C 24 ${centerY}, 24 ${targetY}, 48 ${targetY}`;
                    return (
                      <g key={account.slot}>
                        <path
                          d={pathD}
                          fill="none"
                          stroke={meta.strokeColor}
                          strokeWidth={meta.isActive ? 2 : 1.5}
                          strokeOpacity={meta.isActive ? 0.22 : 0.12}
                        />
                        <path
                          d={pathD}
                          fill="none"
                          stroke={meta.strokeColor}
                          strokeWidth={meta.isActive ? 2 : 1.5}
                          strokeDasharray={meta.isActive ? "6 6" : "4 4"}
                          strokeOpacity={meta.isActive ? 0.92 : 0.48}
                          className={meta.isActive ? "animate-pipeline-flow" : ""}
                        />
                      </g>
                    );
                  })
                )}
              </svg>

              {/* Account Pool Branches */}
              <div className="min-w-[230px] flex-1 space-y-2.5">
                {accounts.length === 0 ? (
                  <div
                    style={{ height: `${ROW_HEIGHT}px` }}
                    className="flex items-center justify-between rounded-xl border border-dashed border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5"
                  >
                    <span className="font-mono text-xs font-medium text-[var(--status-err-text)]">
                      {loading ? "Probing account pool..." : "0 Accounts Configured"}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      Offline
                    </span>
                  </div>
                ) : (
                  accounts.map((account, idx) => {
                    const meta = getAccountStatusMeta(account.status);
                    const isPrimary = idx === activeSlotIndex;
                    const isInspected = inspectedSlotName === account.slot;
                    return (
                      <button
                        key={account.slot}
                        type="button"
                        onMouseEnter={() => setHoveredSlot(account.slot)}
                        onMouseLeave={() => setHoveredSlot(null)}
                        onFocus={() => setHoveredSlot(account.slot)}
                        onBlur={() => setHoveredSlot(null)}
                        onClick={() =>
                          onSelectSlot(
                            selectedSlot === account.slot ? null : account.slot
                          )
                        }
                        style={{ height: `${ROW_HEIGHT}px` }}
                        aria-pressed={selectedSlot === account.slot}
                        className={`flex w-full flex-col justify-center rounded-xl border px-3 py-2 text-left transition-all ${
                          isInspected
                            ? "border-[var(--border-strong)] bg-[var(--bg-surface)] ring-1 ring-white/10"
                            : meta.isActive
                              ? "border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 opacity-75 hover:opacity-100"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-[var(--text-primary)]">
                              {account.slot}
                            </span>
                            <span className="shrink-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                              {account.countryCode}
                            </span>
                          </div>

                          <span
                            className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>

                        <div className="mt-1 flex w-full items-center justify-between gap-2 pl-4">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {isPrimary ? (
                              <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                                Next
                              </span>
                            ) : (
                              <span className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                                {formatQualityTier(account.tier)}
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                            {formatLatency(account.latencyMs)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <svg
                viewBox={`0 0 48 ${svgHeight}`}
                style={{ height: `${svgHeight}px` }}
                className="w-6 shrink-0 xl:w-8"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {accounts.length === 0 ? (
                  <path
                    d={`M 0 ${centerY} C 24 ${centerY}, 24 ${centerY}, 48 ${centerY}`}
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                  />
                ) : (
                  accounts.map((account, idx) => {
                    const sourceY = idx * ROW_PITCH + ROW_HEIGHT / 2;
                    const meta = getAccountStatusMeta(account.status);
                    const pathD = `M 0 ${sourceY} C 24 ${sourceY}, 24 ${centerY}, 48 ${centerY}`;
                    return (
                      <g key={account.slot}>
                        <path
                          d={pathD}
                          fill="none"
                          stroke={meta.strokeColor}
                          strokeWidth={meta.isActive ? 2 : 1.5}
                          strokeOpacity={meta.isActive ? 0.22 : 0.12}
                        />
                        <path
                          d={pathD}
                          fill="none"
                          stroke={meta.strokeColor}
                          strokeWidth={meta.isActive ? 2 : 1.5}
                          strokeDasharray={meta.isActive ? "6 6" : "4 4"}
                          strokeOpacity={meta.isActive ? 0.92 : 0.48}
                          className={meta.isActive ? "animate-pipeline-flow" : ""}
                        />
                      </g>
                    );
                  })
                )}
              </svg>
            </div>

            {/* Node 4: Tidal Direct CDN */}
            <div className="w-[136px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3 xl:w-[150px]">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                  <IconZap className="h-3.5 w-3.5 text-emerald-400" />
                </span>
                <span className="text-xs font-semibold tracking-tight">
                  Tidal Direct CDN
                </span>
              </div>
              <p className="mt-2 font-mono text-[11px] leading-snug text-[var(--text-muted)]">
                FLAC / Hi-Res origin
              </p>
            </div>
          </div>

          {/* Direct Return Path: Tidal Direct CDN -> BitChord */}
          <div className="relative mt-2 px-[64px] xl:px-[72px]">
            <svg
              viewBox="0 0 800 44"
              className="h-11 w-full overflow-visible"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M 800 0 L 800 22 Q 800 30 792 30 L 8 30 Q 0 30 0 22 L 0 4"
                fill="none"
                stroke={hasHealthy ? "#34d399" : "#71717a"}
                strokeOpacity={hasHealthy ? 0.22 : 0.25}
                strokeWidth="2"
              />
              <path
                d="M 800 0 L 800 22 Q 800 30 792 30 L 8 30 Q 0 30 0 22 L 0 4"
                fill="none"
                stroke={hasHealthy ? "#34d399" : "#71717a"}
                strokeWidth="2"
                strokeDasharray="6 6"
                strokeOpacity={hasHealthy ? 0.9 : 0.45}
                className={hasHealthy ? "animate-pipeline-flow-reverse" : ""}
              />
              <path
                d="M -5 10 L 0 2 L 5 10"
                fill="none"
                stroke={hasHealthy ? "#34d399" : "#71717a"}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={hasHealthy ? 0.95 : 0.5}
              />
            </svg>
            <div className="pointer-events-none absolute inset-x-0 top-[18px] flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-ok-border)] bg-[var(--bg-page)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--status-ok-text)] shadow-sm">
                <IconZap className="h-3 w-3" />
                <span>Direct Stream (0 Byte Vercel Proxy)</span>
              </span>
            </div>
          </div>
        </div>

        {/* Mobile Vertical Lane 1 */}
        <div className="mt-4 lg:hidden">
          <div className="flex flex-col items-stretch">
            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconRadio className="h-4 w-4 text-emerald-400" />
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    BitChord
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Primary source
                </span>
              </div>
            </div>

            <VerticalConnector active={hasHealthy} offline={isOffline} />

            {/* Mobile Tidal Account Pool Branches */}
            <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)]/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                <span>Tidal Account Pool</span>
                <span className="font-mono">{accounts.length} slots</span>
              </div>
              {accounts.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2.5 font-mono text-xs text-[var(--status-err-text)]">
                  {loading ? "Probing account pool..." : "0 Accounts Configured"}
                </div>
              ) : (
                accounts.map((account, idx) => {
                  const meta = getAccountStatusMeta(account.status);
                  const isPrimary = idx === activeSlotIndex;
                  const isInspected = inspectedSlotName === account.slot;
                  return (
                    <button
                      key={account.slot}
                      type="button"
                      onClick={() =>
                        onSelectSlot(
                          selectedSlot === account.slot ? null : account.slot
                        )
                      }
                      className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                        isInspected
                          ? "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-4 w-1 shrink-0 rounded-full ${
                            meta.isActive
                              ? "bg-emerald-400"
                              : meta.isWarning
                                ? "bg-amber-400/70"
                                : "bg-rose-400/70"
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          {account.slot}
                        </span>
                        <span className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                          {account.countryCode}
                        </span>
                        {isPrimary && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                            Next
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {formatLatency(account.latencyMs)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <VerticalConnector active={hasHealthy} offline={isOffline} />

            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconZap className="h-4 w-4 text-emerald-400" />
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    Tidal Direct CDN
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  FLAC / Hi-Res
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Mono Slot Inspect Readout */}
        <div className="mt-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-3">
          {inspectedAccount ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  {inspectedAccount.slot}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${
                    getAccountStatusMeta(inspectedAccount.status).badgeClass
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      getAccountStatusMeta(inspectedAccount.status).dotClass
                    }`}
                  />
                  {getAccountStatusMeta(inspectedAccount.status).label}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-secondary)]">
                  <IconGlobe className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  {inspectedAccount.countryCode}
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {formatLatency(inspectedAccount.latencyMs)}
                </span>
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  {formatQualityTier(inspectedAccount.tier)}
                </span>
              </div>
              <span className="truncate font-mono text-xs text-[var(--text-muted)]">
                {inspectedAccount.detail}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between font-mono text-xs text-[var(--text-muted)]">
              <span>
                {loading
                  ? "Inspecting Tidal account pool..."
                  : "No active pool slots available to inspect."}
              </span>
              <span>Hover or select any Pool slot</span>
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Lanes 2 & 3 (Isolated, Zero Upstream Fallback) */}
      <div className="mt-4 space-y-4">
        {dedicatedLanes.map((lane) => (
          <div
            key={lane.id}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)]/45 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {lane.laneLabel}
                </span>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {lane.title}
                </h3>
                {lane.modeBadge && (
                  <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                    {lane.modeBadge}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {formatLatency(lane.latencyMs)}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${lane.meta.badgeClass}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${lane.meta.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{lane.meta.label}</span>
                </span>
              </div>
            </div>

            {/* Desktop Horizontal Dedicated Flow */}
            <div className="mt-4 hidden items-center md:flex">
              <div className="min-w-0 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                    <IconRadio className="h-3.5 w-3.5 text-emerald-400" />
                  </span>
                  <span className="truncate text-xs font-semibold tracking-tight">
                    BitChord
                  </span>
                </div>
                <p className="mt-1.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {lane.clientSub}
                </p>
              </div>

              <HorizontalConnector
                active={lane.meta.active}
                offline={lane.meta.offline}
              />

              <div className="min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                    {lane.providerIcon}
                  </span>
                  <span className="truncate text-xs font-semibold tracking-tight">
                    {lane.providerTitle}
                  </span>
                </div>
                <p className="mt-1.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {lane.providerSub}
                </p>
              </div>

              <HorizontalConnector
                active={lane.meta.active}
                offline={lane.meta.offline}
              />

              <div className="min-w-0 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-2 text-[var(--text-primary)]">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                    <IconZap className="h-3.5 w-3.5 text-emerald-400" />
                  </span>
                  <span className="truncate text-xs font-semibold tracking-tight">
                    {lane.cdnTitle}
                  </span>
                </div>
                <p className="mt-1.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {lane.cdnSub}
                </p>
              </div>
            </div>

            {/* Mobile Vertical Dedicated Flow */}
            <div className="mt-4 flex flex-col items-stretch md:hidden">
              <div className="flex items-center justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-2">
                  <IconRadio className="h-4 w-4 text-emerald-400" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    BitChord
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {lane.clientSub}
                </span>
              </div>

              <VerticalConnector
                active={lane.meta.active}
                offline={lane.meta.offline}
              />

              <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-2">
                  {lane.providerIcon}
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {lane.providerTitle}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {lane.providerSub}
                </span>
              </div>

              <VerticalConnector
                active={lane.meta.active}
                offline={lane.meta.offline}
              />

              <div className="flex items-center justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-2">
                  <IconZap className="h-4 w-4 text-emerald-400" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {lane.cdnTitle}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {lane.cdnSub}
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-[11px] text-[var(--text-muted)]">
              <span className="truncate">{lane.detail}</span>
              <span className="shrink-0 text-[var(--text-secondary)]">
                0-Byte Proxy Direct CDN
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
