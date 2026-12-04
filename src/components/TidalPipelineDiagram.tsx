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
  status,
  highlighted = false,
  dimmed = false,
  gradientId,
  glowClass,
}: {
  status: DedicatedRouteHealthStatus;
  highlighted?: boolean;
  dimmed?: boolean;
  /** ID gradasi SVG jalur (mis. "lane-grad-tidal") — dipakai saat jalur sehat. */
  gradientId?: string;
  /** Kelas glow jalur untuk animasi aliran. */
  glowClass?: string;
}) {
  const isHealthy = status === "healthy";
  const isDegraded = status === "degraded";
  const stroke =
    isHealthy && gradientId
      ? `url(#${gradientId})`
      : isHealthy
        ? "var(--status-ok)"
        : isDegraded
          ? "var(--status-warn)"
          : "var(--status-err)";
  const flowWidth = highlighted ? 2.5 : isHealthy ? 2 : 1.75;
  const flowClass = isHealthy
    ? `animate-pipeline-flow ${glowClass ?? "pipeline-flow-active"}`
    : isDegraded
      ? "animate-pipeline-flow-degraded"
      : "";

  return (
    <div
      className="flex w-5 shrink-0 items-center justify-center transition-opacity duration-150 ease-out xl:w-7"
      style={{ opacity: dimmed ? 0.35 : 1 }}
    >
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
          stroke="var(--border-hairline)"
          strokeWidth="1.5"
        />
        <line
          x1="0"
          y1="10"
          x2="34"
          y2="10"
          stroke={stroke}
          strokeWidth={flowWidth}
          strokeDasharray={isHealthy ? "6 6" : isDegraded ? "4 8" : "3 6"}
          strokeOpacity={isHealthy ? 0.95 : isDegraded ? 0.72 : 0.38}
          className={flowClass}
        />
        <path
          d="M31 6 L37 10 L31 14"
          fill="none"
          stroke={stroke}
          strokeWidth={highlighted ? 2.1 : 1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={isHealthy ? 0.95 : isDegraded ? 0.75 : 0.45}
        />
      </svg>
    </div>
  );
}

function VerticalConnector({
  status,
  highlighted = false,
  dimmed = false,
  gradientId,
  glowClass,
}: {
  status: DedicatedRouteHealthStatus;
  highlighted?: boolean;
  dimmed?: boolean;
  /** ID gradasi SVG jalur (mis. "lane-grad-tidal-v") — dipakai saat jalur sehat. */
  gradientId?: string;
  /** Kelas glow jalur untuk animasi aliran. */
  glowClass?: string;
}) {
  const isHealthy = status === "healthy";
  const isDegraded = status === "degraded";
  const stroke =
    isHealthy && gradientId
      ? `url(#${gradientId})`
      : isHealthy
        ? "var(--status-ok)"
        : isDegraded
          ? "var(--status-warn)"
          : "var(--status-err)";
  const flowWidth = highlighted ? 2.5 : isHealthy ? 2 : 1.75;
  const flowClass = isHealthy
    ? `animate-pipeline-flow ${glowClass ?? "pipeline-flow-active"}`
    : isDegraded
      ? "animate-pipeline-flow-degraded"
      : "";

  return (
    <div
      className="flex h-7 items-center justify-center transition-opacity duration-150 ease-out"
      style={{ opacity: dimmed ? 0.35 : 1 }}
    >
      <svg viewBox="0 0 20 28" className="h-7 w-5" aria-hidden="true">
        <line
          x1="10"
          y1="0"
          x2="10"
          y2="22"
          stroke="var(--border-hairline)"
          strokeWidth="1.5"
        />
        <line
          x1="10"
          y1="0"
          x2="10"
          y2="22"
          stroke={stroke}
          strokeWidth={flowWidth}
          strokeDasharray={isHealthy ? "5 5" : isDegraded ? "4 8" : "3 6"}
          strokeOpacity={isHealthy ? 0.95 : isDegraded ? 0.72 : 0.38}
          className={flowClass}
        />
        <path
          d="M6 19 L10 25 L14 19"
          fill="none"
          stroke={stroke}
          strokeWidth={highlighted ? 2.1 : 1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={isHealthy ? 0.95 : isDegraded ? 0.75 : 0.45}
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
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [activeLaneId, setActiveLaneId] = useState<string | null>(null);
  const [pinnedNodeId, setPinnedNodeId] = useState<string | null>(null);
  const [pinnedLaneId, setPinnedLaneId] = useState<string | null>(null);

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

  const effectiveNodeId =
    activeNodeId ?? pinnedNodeId ?? (selectedSlot ? `slot:${selectedSlot}` : null);
  const effectiveLaneId =
    activeLaneId ?? pinnedLaneId ?? (selectedSlot ? "lane-1" : null);

  const lane1ConnectorStatus: DedicatedRouteHealthStatus = isOffline
    ? "offline"
    : hasHealthy
      ? "healthy"
      : "degraded";

  const operationalLanesCount =
    (tidalLaneStatus === "healthy" ? 1 : 0) +
    (neteaseRoute?.status === "healthy" ? 1 : 0) +
    (archiveRoute?.status === "healthy" ? 1 : 0);

  const inspectedSlotName =
    effectiveNodeId?.startsWith("slot:") ? effectiveNodeId.slice(5) : null;

  const inspectedAccount: PublicAccountHealth | null =
    accounts.find((acc) => acc.slot === inspectedSlotName) ?? null;

  function getNodeProps(nodeId: string, laneId: string) {
    return {
      tabIndex: 0,
      onMouseEnter: () => {
        setActiveNodeId(nodeId);
        setActiveLaneId(laneId);
      },
      onMouseLeave: () => {
        setActiveNodeId(null);
        setActiveLaneId(null);
      },
      onFocus: () => {
        setActiveNodeId(nodeId);
        setActiveLaneId(laneId);
      },
      onBlur: () => {
        setActiveNodeId(null);
        setActiveLaneId(null);
      },
      onClick: () => {
        if (pinnedNodeId === nodeId) {
          setPinnedNodeId(null);
          setPinnedLaneId(null);
        } else {
          setPinnedNodeId(nodeId);
          setPinnedLaneId(laneId);
        }
        if (selectedSlot) {
          onSelectSlot(null);
        }
      },
    };
  }

  const slotCount = Math.max(accounts.length, 1);
  const svgHeight = slotCount * ROW_PITCH - ROW_GAP;
  const centerY = svgHeight / 2;

  const dedicatedLanes = [
    {
      id: "netease",
      laneLabel: "Lane 2 · Dedicated",
      title: "NetEase Non-VIP",
      accentBar: "lane-accent-netease",
      gradientId: "lane-grad-netease",
      gradientIdV: "lane-grad-netease-v",
      glowClass: "pipeline-flow-netease",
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
      accentBar: "lane-accent-archive",
      gradientId: "lane-grad-archive",
      gradientIdV: "lane-grad-archive-v",
      glowClass: "pipeline-flow-archive",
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
      providerIcon: <IconArchive className="h-3.5 w-3.5 text-emerald-500" />,
      cdnTitle: "Archive.org Direct CDN",
      cdnSub: "24-bit FLAC / MP3 / Ogg",
    },
  ];

  return (
    <section
      aria-labelledby="pipeline-visualizer-heading"
      className="card relative p-5 sm:p-6"
    >
      {/* Definisi gradasi jalur (Lane 1: cyan->blue->indigo, Lane 2: orange->crimson, Lane 3: emerald->teal) */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <linearGradient id="lane-grad-tidal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
          <linearGradient id="lane-grad-tidal-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
          <linearGradient id="lane-grad-netease" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FF6B00" />
            <stop offset="100%" stopColor="#E11D48" />
          </linearGradient>
          <linearGradient id="lane-grad-netease-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF6B00" />
            <stop offset="100%" stopColor="#E11D48" />
          </linearGradient>
          <linearGradient id="lane-grad-archive" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
          <linearGradient id="lane-grad-archive-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
        </defs>
      </svg>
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
              1 Unified Manifest
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            A single unified BitChord manifest queries Tidal, NetEase Non-VIP,
            and Internet Archive in parallel and streams audio directly from
            each upstream CDN with 0-byte proxy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="status-dot status-dot-ok h-2 w-2 rounded-full bg-emerald-400" />
            <span>Healthy / Active</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="status-dot status-dot-warn h-2 w-2 rounded-full bg-amber-400" />
            <span>429 / Degraded</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="status-dot status-dot-err h-2 w-2 rounded-full bg-rose-400" />
            <span>Offline / Error</span>
          </span>
        </div>
      </div>

      {/* Lane 1 (Primary): BitChord -> Tidal Account Pool -> Tidal Direct CDN */}
      <div
        className="relative mt-5 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)]/45 p-4 pt-5 transition-opacity duration-150 ease-out sm:p-5 sm:pt-6"
        style={{
          opacity: effectiveLaneId && effectiveLaneId !== "lane-1" ? 0.35 : 1,
        }}
      >
        <div
          aria-hidden="true"
          className="lane-accent-bar lane-accent-tidal absolute inset-x-0 top-0"
        />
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

            <HorizontalConnector
              status={lane1ConnectorStatus}
              highlighted={effectiveLaneId === "lane-1"}
              gradientId="lane-grad-tidal"
              glowClass="pipeline-flow-tidal"
            />

            {/* Node 2: Vercel Edge */}
            <div
              {...getNodeProps("vercel-edge", "lane-1")}
              role="button"
              className={`w-[138px] shrink-0 cursor-pointer rounded-xl border p-3 transition-all duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-sky-400/50 xl:w-[150px] ${
                effectiveNodeId === "vercel-edge"
                  ? "node-gradient-active pipeline-node-active border-[var(--border-strong)] bg-[var(--bg-surface)] ring-1 ring-sky-400/30"
                  : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]"
              }`}
            >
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

            <HorizontalConnector
              status={lane1ConnectorStatus}
              highlighted={effectiveLaneId === "lane-1"}
              gradientId="lane-grad-tidal"
              glowClass="pipeline-flow-tidal"
            />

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
                    const isSlotHighlighted = inspectedSlotName === account.slot;
                    const isSlotDimmed =
                      Boolean(inspectedSlotName) && !isSlotHighlighted;
                    const pathD = `M 0 ${centerY} C 24 ${centerY}, 24 ${targetY}, 48 ${targetY}`;
                    const flowClass = meta.isActive
                      ? "animate-pipeline-flow pipeline-flow-tidal"
                      : meta.isWarning
                        ? "animate-pipeline-flow-degraded"
                        : "";
                    return (
                      <g
                        key={account.slot}
                        className="transition-opacity duration-150 ease-out"
                        style={{ opacity: isSlotDimmed ? 0.35 : 1 }}
                      >
                        <path
                          d={pathD}
                          fill="none"
                          stroke="var(--border-hairline)"
                          strokeWidth={1.5}
                        />
                        <path
                          d={pathD}
                          fill="none"
                          stroke={
                            meta.isActive
                              ? "url(#lane-grad-tidal)"
                              : meta.strokeColor
                          }
                          strokeWidth={
                            isSlotHighlighted
                              ? 2.75
                              : meta.isActive
                                ? 2
                                : 1.5
                          }
                          strokeDasharray={
                            meta.isActive
                              ? "6 6"
                              : meta.isWarning
                                ? "4 8"
                                : "3 6"
                          }
                          strokeOpacity={
                            meta.isActive ? 0.92 : meta.isWarning ? 0.48 : 0.35
                          }
                          className={flowClass}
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
                    const isSlotDimmed =
                      Boolean(inspectedSlotName) && !isInspected;
                    const slotNodeId = `slot:${account.slot}`;
                    return (
                      <button
                        key={account.slot}
                        type="button"
                        onMouseEnter={() => {
                          setActiveNodeId(slotNodeId);
                          setActiveLaneId("lane-1");
                        }}
                        onMouseLeave={() => {
                          setActiveNodeId(null);
                          setActiveLaneId(null);
                        }}
                        onFocus={() => {
                          setActiveNodeId(slotNodeId);
                          setActiveLaneId("lane-1");
                        }}
                        onBlur={() => {
                          setActiveNodeId(null);
                          setActiveLaneId(null);
                        }}
                        onClick={() => {
                          const next =
                            selectedSlot === account.slot ? null : account.slot;
                          onSelectSlot(next);
                          setPinnedNodeId(next ? slotNodeId : null);
                          setPinnedLaneId(next ? "lane-1" : null);
                        }}
                        style={{
                          height: `${ROW_HEIGHT}px`,
                          opacity: isSlotDimmed ? 0.35 : undefined,
                        }}
                        aria-pressed={selectedSlot === account.slot}
                        className={`flex w-full flex-col justify-center rounded-xl border px-3 py-2 text-left transition-all duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-emerald-400/50 ${
                          isInspected
                            ? "node-gradient-active pipeline-node-active border-[var(--border-strong)] bg-[var(--bg-surface)] ring-1 ring-emerald-400/30"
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
                              <span className="shrink-0 rounded border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--status-ok-text)]">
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
                    const isSlotHighlighted = inspectedSlotName === account.slot;
                    const isSlotDimmed =
                      Boolean(inspectedSlotName) && !isSlotHighlighted;
                    const pathD = `M 0 ${sourceY} C 24 ${sourceY}, 24 ${centerY}, 48 ${centerY}`;
                    const flowClass = meta.isActive
                      ? "animate-pipeline-flow pipeline-flow-tidal"
                      : meta.isWarning
                        ? "animate-pipeline-flow-degraded"
                        : "";
                    return (
                      <g
                        key={account.slot}
                        className="transition-opacity duration-150 ease-out"
                        style={{ opacity: isSlotDimmed ? 0.35 : 1 }}
                      >
                        <path
                          d={pathD}
                          fill="none"
                          stroke="var(--border-hairline)"
                          strokeWidth={1.5}
                        />
                        <path
                          d={pathD}
                          fill="none"
                          stroke={
                            meta.isActive
                              ? "url(#lane-grad-tidal)"
                              : meta.strokeColor
                          }
                          strokeWidth={
                            isSlotHighlighted
                              ? 2.75
                              : meta.isActive
                                ? 2
                                : 1.5
                          }
                          strokeDasharray={
                            meta.isActive
                              ? "6 6"
                              : meta.isWarning
                                ? "4 8"
                                : "3 6"
                          }
                          strokeOpacity={
                            meta.isActive ? 0.92 : meta.isWarning ? 0.48 : 0.35
                          }
                          className={flowClass}
                        />
                      </g>
                    );
                  })
                )}
              </svg>
            </div>

            {/* Node 4: Tidal Direct CDN */}
            <div
              {...getNodeProps("direct-cdn", "lane-1")}
              role="button"
              className={`w-[136px] shrink-0 cursor-pointer rounded-xl border p-3 transition-all duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-emerald-400/50 xl:w-[150px] ${
                effectiveNodeId === "direct-cdn"
                  ? "node-gradient-active pipeline-node-active border-[var(--border-strong)] bg-[var(--bg-surface)] ring-1 ring-emerald-400/30"
                  : "border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]"
              }`}
            >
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
                stroke="var(--border-hairline)"
                strokeWidth="1.5"
              />
              <path
                d="M 800 0 L 800 22 Q 800 30 792 30 L 8 30 Q 0 30 0 22 L 0 4"
                fill="none"
                stroke={
                  hasHealthy
                    ? "url(#lane-grad-tidal)"
                    : isOffline
                      ? "var(--status-err)"
                      : "var(--status-warn)"
                }
                strokeWidth={effectiveNodeId === "direct-cdn" ? 2.5 : 2}
                strokeDasharray={hasHealthy ? "6 6" : isOffline ? "3 6" : "4 8"}
                strokeOpacity={hasHealthy ? 0.9 : isOffline ? 0.35 : 0.65}
                className={
                  hasHealthy
                    ? "animate-pipeline-flow-reverse pipeline-flow-tidal"
                    : isOffline
                      ? ""
                      : "animate-pipeline-flow-degraded"
                }
              />
              <path
                d="M -5 10 L 0 2 L 5 10"
                fill="none"
                stroke={
                  hasHealthy
                    ? "url(#lane-grad-tidal)"
                    : isOffline
                      ? "var(--status-err)"
                      : "var(--status-warn)"
                }
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={hasHealthy ? 0.95 : 0.5}
              />
            </svg>
            <div className="pointer-events-none absolute inset-x-0 top-[18px] flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-ok-border)] bg-[var(--bg-page)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--status-ok-text)] shadow-sm">
                <IconZap className="h-3 w-3" />
                <span>Direct CDN (0B Proxy)</span>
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

            <VerticalConnector
              status={lane1ConnectorStatus}
              highlighted={effectiveLaneId === "lane-1"}
              gradientId="lane-grad-tidal-v"
              glowClass="pipeline-flow-tidal"
            />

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
                          <span className="rounded border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--status-ok-text)]">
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

            <VerticalConnector
              status={lane1ConnectorStatus}
              highlighted={effectiveLaneId === "lane-1"}
              gradientId="lane-grad-tidal-v"
              glowClass="pipeline-flow-tidal"
            />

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

      </div>

      {/* Dedicated Lanes 2 & 3 (Isolated, Zero Upstream Fallback) */}
      <div className="mt-4 space-y-4">
        {dedicatedLanes.map((lane) => {
          const laneKey = lane.id === "netease" ? "lane-2" : "lane-3";
          const laneStatus: DedicatedRouteHealthStatus = lane.meta.active
            ? "healthy"
            : lane.meta.offline
              ? "offline"
              : "degraded";
          const isLaneDimmed =
            Boolean(effectiveLaneId) && effectiveLaneId !== laneKey;
          const isLaneHighlighted = effectiveLaneId === laneKey;

          return (
          <div
            key={lane.id}
            className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)]/45 p-4 pt-5 transition-opacity duration-150 ease-out sm:p-5 sm:pt-6"
            style={{ opacity: isLaneDimmed ? 0.35 : 1 }}
          >
            <div
              aria-hidden="true"
              className={`lane-accent-bar ${lane.accentBar} absolute inset-x-0 top-0`}
            />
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
                status={laneStatus}
                highlighted={isLaneHighlighted}
                gradientId={lane.gradientId}
                glowClass={lane.glowClass}
              />

              <div
                {...getNodeProps(lane.id, laneKey)}
                role="button"
                className={`min-w-0 flex-1 cursor-pointer rounded-xl border p-3 transition-all duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-emerald-400/50 ${
                  effectiveNodeId === lane.id
                    ? "node-gradient-active pipeline-node-active border-[var(--border-strong)] bg-[var(--bg-surface)] ring-1 ring-emerald-400/30"
                    : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]"
                }`}
              >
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
                status={laneStatus}
                highlighted={isLaneHighlighted}
                gradientId={lane.gradientId}
                glowClass={lane.glowClass}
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
                status={laneStatus}
                highlighted={isLaneHighlighted}
                gradientId={lane.gradientIdV}
                glowClass={lane.glowClass}
              />

              <div
                {...getNodeProps(lane.id, laneKey)}
                role="button"
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 transition-all duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-emerald-400/50 ${
                  effectiveNodeId === lane.id
                    ? "node-gradient-active pipeline-node-active border-[var(--border-strong)] bg-[var(--bg-surface)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                }`}
              >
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
                status={laneStatus}
                highlighted={isLaneHighlighted}
                gradientId={lane.gradientIdV}
                glowClass={lane.glowClass}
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
          );
        })}
      </div>

      {/* Docked Status Inspector */}
      <div
        aria-live="polite"
        className="inspector-glass mt-4 rounded-xl px-4 py-3"
      >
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
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {formatQualityTier(inspectedAccount.tier)}
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {formatLatency(inspectedAccount.latencyMs)}
              </span>
            </div>
            <span className="truncate font-mono text-xs text-[var(--text-muted)]">
              {inspectedAccount.detail}
            </span>
          </div>
        ) : effectiveNodeId === "netease" ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                NetEase Non-VIP
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${neteaseMeta.badgeClass}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${neteaseMeta.dotClass}`}
                />
                {neteaseMeta.label}
              </span>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                {neteaseRoute?.mode === "custom-api" ? "Custom API" : "Direct"}
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Non-VIP Only
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {formatLatency(neteaseRoute?.latencyMs)}
              </span>
            </div>
            <span className="truncate font-mono text-xs text-[var(--text-muted)]">
              {neteaseRoute?.detail ?? "Dedicated NetEase probe"}
            </span>
          </div>
        ) : effectiveNodeId === "archive" ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                Internet Archive
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${archiveMeta.badgeClass}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${archiveMeta.dotClass}`}
                />
                {archiveMeta.label}
              </span>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                archive.org Audio
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Zero-Proxy
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {formatLatency(archiveRoute?.latencyMs)}
              </span>
            </div>
            <span className="truncate font-mono text-xs text-[var(--text-muted)]">
              {archiveRoute?.detail ?? "Dedicated Archive probe"}
            </span>
          </div>
        ) : effectiveNodeId === "vercel-edge" ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                Vercel Edge ({data?.system.region ?? "sin1"})
              </span>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                {operationalLanesCount}/3 Lanes Operational
              </span>
            </div>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              checkedAt: {data?.system.checkedAt ?? "—"}
            </span>
          </div>
        ) : effectiveNodeId === "direct-cdn" ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                Tidal Direct CDN
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${tidalLaneMeta.badgeClass}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${tidalLaneMeta.dotClass}`}
                />
                {tidalLaneMeta.label}
              </span>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                Direct CDN (0B Proxy)
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {formatLatency(data?.summary.avgLatencyMs)}
              </span>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              FLAC / Hi-Res direct stream
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between font-mono text-xs text-[var(--text-muted)]">
            <span>
              Arahkan kursor atau ketuk node untuk melihat detail latensi dan
              status jalur
            </span>
            <span className="hidden shrink-0 sm:inline">
              {operationalLanesCount}/3 Lanes Operational
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
