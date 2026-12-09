"use client";

import { useState } from "react";
import {
  formatCheckedAt,
  formatLatency,
  formatQualityTier,
  getAccountStatusMeta,
  getRouteStatusMeta,
} from "./health-utils";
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

function FlowConnector({
  status,
  orientation,
  highlighted = false,
  dimmed = false,
  gradientId,
  glowClass,
}: {
  status: DedicatedRouteHealthStatus;
  orientation: "horizontal" | "vertical";
  highlighted?: boolean;
  dimmed?: boolean;
  gradientId: string;
  glowClass: string;
}) {
  const isHealthy = status === "healthy";
  const isDegraded = status === "degraded";
  const stroke = isHealthy
    ? `url(#${gradientId})`
    : isDegraded
      ? "var(--warning)"
      : "var(--error)";
  const flowWidth = highlighted ? 2.5 : isHealthy ? 2 : 1.75;
  const flowClass = isHealthy
    ? `animate-pipeline-flow ${glowClass}`
    : isDegraded
      ? "animate-pipeline-flow-degraded"
      : "";

  if (orientation === "vertical") {
    return (
      <div
        className="flex h-7 items-center justify-center transition-opacity duration-state-change ease-state-change"
        style={{ opacity: dimmed ? 0.35 : 1 }}
      >
        <svg viewBox="0 0 20 28" className="h-7 w-5" aria-hidden="true">
          <line
            x1="10"
            y1="0"
            x2="10"
            y2="22"
            stroke="var(--outline-variant)"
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
            strokeOpacity={isHealthy ? 0.95 : isDegraded ? 0.72 : 0.42}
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

  return (
    <div
      className="flex w-7 shrink-0 items-center justify-center transition-opacity duration-state-change ease-state-change"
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
          stroke="var(--outline-variant)"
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
          strokeOpacity={isHealthy ? 0.95 : isDegraded ? 0.72 : 0.42}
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
  const region = data?.system.region ?? "sin1";
  const checkedAtLabel = formatCheckedAt(data?.system.checkedAt);

  const tidalLaneStatus: DedicatedRouteHealthStatus | undefined = !data
    ? undefined
    : data.system.status === "operational"
      ? "healthy"
      : data.system.status === "degraded"
        ? "degraded"
        : "offline";
  const tidalLaneMeta = getRouteStatusMeta(tidalLaneStatus, loading);

  const neteaseRoute = data?.dedicatedRoutes?.netease;
  const neteaseMeta = getRouteStatusMeta(neteaseRoute?.status, loading);

  const archiveRoute = data?.dedicatedRoutes?.archive;
  const archiveMeta = getRouteStatusMeta(archiveRoute?.status, loading);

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

  const inspectedSlotName = effectiveNodeId?.startsWith("slot:")
    ? effectiveNodeId.slice(5)
    : null;

  const inspectedAccount: PublicAccountHealth | null =
    accounts.find((acc) => acc.slot === inspectedSlotName) ?? null;

  function getNodeProps(nodeId: string, laneId: string) {
    return {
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

  function renderNodeClass(nodeId: string) {
    const isActive = effectiveNodeId === nodeId;
    return `text-left min-h-[44px] flex flex-col justify-center gap-gutter-xs p-gutter-md rounded-md border transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
      isActive
        ? "bg-surface-container-high border-primary ring-1 ring-primary/40"
        : "bg-surface-container border-outline-variant hover:bg-surface-container-high"
    }`;
  }

  const neteaseStatus: DedicatedRouteHealthStatus = neteaseMeta.active
    ? "healthy"
    : neteaseMeta.offline
      ? "offline"
      : "degraded";

  const archiveStatus: DedicatedRouteHealthStatus = archiveMeta.active
    ? "healthy"
    : archiveMeta.offline
      ? "offline"
      : "degraded";

  const lanesCountClass =
    operationalLanesCount === 3
      ? "text-success"
      : operationalLanesCount > 0
        ? "text-warning"
        : "text-error";

  function renderInspectorSummary() {
    if (inspectedAccount) {
      const slotMeta = getAccountStatusMeta(inspectedAccount.status);
      return `${inspectedAccount.slot} (${inspectedAccount.countryCode}) · Status: ${slotMeta.label} · Tier: ${formatQualityTier(inspectedAccount.tier)} · Latency: ${formatLatency(inspectedAccount.latencyMs)} · ${inspectedAccount.detail}`;
    }

    switch (effectiveNodeId) {
      case "bitchord":
        return `BitChord · Primary source host · Region ${region} · Status: ${tidalLaneMeta.label}`;
      case "vercel-edge":
        return `Vercel Edge (${region}) · Pool router & MPD · Failover cap: ${data?.pipeline.timeoutMs ?? 4000} ms · Checked: ${checkedAtLabel}`;
      case "direct-cdn":
        return `Tidal Direct CDN · FLAC / Hi-Res origin · 0-Byte Proxy · Avg Latency: ${formatLatency(data?.summary.avgLatencyMs)}`;
      case "netease-provider":
        return `NetEase Non-VIP · ${neteaseRoute?.mode === "custom-api" ? "Custom API" : "Direct Client"} · Status: ${neteaseMeta.label} · Latency: ${formatLatency(neteaseRoute?.latencyMs)} · ${neteaseRoute?.detail ?? "Checking"}`;
      case "netease-cdn":
        return `NetEase Direct CDN · FLAC / MP3 320kbps · 0-Byte Proxy · Latency: ${formatLatency(neteaseRoute?.latencyMs)}`;
      case "archive-provider":
        return `Internet Archive · Archive.org metadata · Status: ${archiveMeta.label} · Latency: ${formatLatency(archiveRoute?.latencyMs)} · ${archiveRoute?.detail ?? "Checking"}`;
      case "archive-cdn":
        return `Archive.org Direct CDN · 24-bit FLAC / MP3 / Ogg · 0-Byte Proxy · Latency: ${formatLatency(archiveRoute?.latencyMs)}`;
      default:
        return "Pilih salah satu node di atas untuk melihat detail latensi dan status jalur.";
    }
  }

  const slotButtons =
    accounts.length === 0 ? (
      <div className="flex min-h-[44px] items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border border-dashed border-error/50 bg-error-container text-on-error-container">
        <span className="font-label text-label-sm">
          {loading ? "Memeriksa pool akun..." : "0 Akun Terkonfigurasi"}
        </span>
        <span className="font-mono text-mono-sm">Offline</span>
      </div>
    ) : (
      accounts.map((account, idx) => {
        const meta = getAccountStatusMeta(account.status);
        const isNext = idx === activeSlotIndex;
        const slotNodeId = `slot:${account.slot}`;
        const isActive = effectiveNodeId === slotNodeId;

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
              const next = selectedSlot === account.slot ? null : account.slot;
              onSelectSlot(next);
              setPinnedNodeId(next ? slotNodeId : null);
              setPinnedLaneId(next ? "lane-1" : null);
            }}
            aria-pressed={selectedSlot === account.slot}
            className={`text-left min-h-[44px] flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isActive
                ? "bg-surface-container-high border-primary ring-1 ring-primary/40"
                : "bg-surface-container border-outline-variant hover:bg-surface-container-high"
            }`}
          >
            <div className="flex flex-wrap items-center gap-gutter-xs min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                aria-hidden="true"
              />
              <span className="font-label text-label-lg text-on-surface">
                {account.slot}
              </span>
              <span className="font-label text-label-sm text-outline truncate">
                {account.countryCode} ·{" "}
                {isNext ? "Next" : formatQualityTier(account.tier)}
              </span>
            </div>
            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
              {formatLatency(account.latencyMs)}
            </span>
          </button>
        );
      })
    );

  return (
    <section
      aria-labelledby="pipeline-heading"
      className="flex flex-col gap-gutter-lg p-gutter-lg rounded-lg bg-surface-container-low border border-outline-variant"
    >
      {/* Gradient defs for animated SVG pipeline connectors */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <linearGradient id="stitch-grad-tidal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--primary-container)" />
            <stop offset="55%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--success)" />
          </linearGradient>
          <linearGradient id="stitch-grad-tidal-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary-container)" />
            <stop offset="55%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--success)" />
          </linearGradient>
          <linearGradient id="stitch-grad-netease" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--tertiary-container)" />
            <stop offset="100%" stopColor="var(--primary-container)" />
          </linearGradient>
          <linearGradient id="stitch-grad-netease-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--tertiary-container)" />
            <stop offset="100%" stopColor="var(--primary-container)" />
          </linearGradient>
          <linearGradient id="stitch-grad-archive" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--success)" />
            <stop offset="100%" stopColor="var(--primary-container)" />
          </linearGradient>
          <linearGradient id="stitch-grad-archive-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--success)" />
            <stop offset="100%" stopColor="var(--primary-container)" />
          </linearGradient>
        </defs>
      </svg>

      <header className="flex flex-wrap items-start justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2
              id="pipeline-heading"
              className="font-headline text-headline-md text-on-surface"
            >
              Multi-Lane Direct Pipeline
            </h2>
            <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-mono text-mono-sm">
              {region}
            </span>
            <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-sm">
              1 Unified Manifest
            </span>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant max-w-prose">
            Satu manifest BitChord melakukan query paralel ke Tidal, NetEase
            Non-VIP, dan Internet Archive, lalu mengalirkan audio langsung dari
            CDN upstream.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="flex items-center gap-gutter-xs">
            <span
              className="w-2 h-2 rounded-full bg-success"
              aria-hidden="true"
            />
            <span className="font-label text-label-sm text-on-surface-variant">
              Healthy / Active
            </span>
          </div>
          <div className="flex items-center gap-gutter-xs">
            <span
              className="w-2 h-2 rounded-full bg-warning"
              aria-hidden="true"
            />
            <span className="font-label text-label-sm text-on-surface-variant">
              429 / Degraded
            </span>
          </div>
          <div className="flex items-center gap-gutter-xs">
            <span className="w-2 h-2 rounded-full bg-error" aria-hidden="true" />
            <span className="font-label text-label-sm text-on-surface-variant">
              Offline / Error
            </span>
          </div>
        </div>
      </header>

      {/* Lane 1 Pipeline */}
      <div
        className="flex flex-col gap-gutter-md p-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant transition-opacity duration-state-change ease-state-change"
        style={{
          opacity: effectiveLaneId && effectiveLaneId !== "lane-1" ? 0.45 : 1,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-label text-label-sm uppercase text-outline">
              Lane 1 · Primary
            </span>
            <span className="font-title text-title-md text-on-surface">
              Tidal Account Pool
            </span>
            <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-md bg-surface-container text-on-surface-variant border border-outline-variant">
              Round-Robin + 4s Failover
            </span>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
              {formatLatency(data?.summary.avgLatencyMs)}
            </span>
            <span
              role="status"
              className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${tidalLaneMeta.badgeClass}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${tidalLaneMeta.dotClass}`}
                aria-hidden="true"
              />
              <span>{tidalLaneMeta.label}</span>
            </span>
          </div>
        </div>

        {/* Desktop Horizontal Flow */}
        <div className="hidden lg:grid lg:grid-cols-[1fr_auto_1fr_auto_1.4fr_auto_1fr] items-center gap-gutter-xs">
          <button
            type="button"
            {...getNodeProps("bitchord", "lane-1")}
            className={renderNodeClass("bitchord")}
          >
            <span className="font-title text-title-md text-on-surface">
              BitChord
            </span>
            <span className="font-body text-body-sm text-outline">
              Primary source host
            </span>
          </button>

          <FlowConnector
            orientation="horizontal"
            status={lane1ConnectorStatus}
            highlighted={effectiveLaneId === "lane-1"}
            gradientId="stitch-grad-tidal"
            glowClass="pipeline-flow-tidal"
          />

          <button
            type="button"
            {...getNodeProps("vercel-edge", "lane-1")}
            className={renderNodeClass("vercel-edge")}
          >
            <span className="font-title text-title-md text-on-surface">
              Vercel Edge ({region})
            </span>
            <span className="font-body text-body-sm text-outline">
              Pool router &amp; MPD
            </span>
          </button>

          <FlowConnector
            orientation="horizontal"
            status={lane1ConnectorStatus}
            highlighted={effectiveLaneId === "lane-1"}
            gradientId="stitch-grad-tidal"
            glowClass="pipeline-flow-tidal"
          />

          <div className="flex flex-col gap-gutter-xs">{slotButtons}</div>

          <FlowConnector
            orientation="horizontal"
            status={lane1ConnectorStatus}
            highlighted={effectiveLaneId === "lane-1"}
            gradientId="stitch-grad-tidal"
            glowClass="pipeline-flow-tidal"
          />

          <button
            type="button"
            {...getNodeProps("direct-cdn", "lane-1")}
            className={renderNodeClass("direct-cdn")}
          >
            <span className="font-title text-title-md text-on-surface">
              Tidal Direct CDN
            </span>
            <span className="font-body text-body-sm text-outline">
              FLAC / Hi-Res origin
            </span>
          </button>
        </div>

        {/* Mobile Vertical Flow */}
        <div className="flex flex-col items-stretch lg:hidden">
          <button
            type="button"
            {...getNodeProps("bitchord", "lane-1")}
            className={renderNodeClass("bitchord")}
          >
            <span className="font-title text-title-md text-on-surface">
              BitChord
            </span>
            <span className="font-body text-body-sm text-outline">
              Primary source host
            </span>
          </button>

          <FlowConnector
            orientation="vertical"
            status={lane1ConnectorStatus}
            highlighted={effectiveLaneId === "lane-1"}
            gradientId="stitch-grad-tidal-v"
            glowClass="pipeline-flow-tidal"
          />

          <button
            type="button"
            {...getNodeProps("vercel-edge", "lane-1")}
            className={renderNodeClass("vercel-edge")}
          >
            <span className="font-title text-title-md text-on-surface">
              Vercel Edge ({region})
            </span>
            <span className="font-body text-body-sm text-outline">
              Pool router &amp; MPD
            </span>
          </button>

          <FlowConnector
            orientation="vertical"
            status={lane1ConnectorStatus}
            highlighted={effectiveLaneId === "lane-1"}
            gradientId="stitch-grad-tidal-v"
            glowClass="pipeline-flow-tidal"
          />

          <div className="flex flex-col gap-gutter-xs">{slotButtons}</div>

          <FlowConnector
            orientation="vertical"
            status={lane1ConnectorStatus}
            highlighted={effectiveLaneId === "lane-1"}
            gradientId="stitch-grad-tidal-v"
            glowClass="pipeline-flow-tidal"
          />

          <button
            type="button"
            {...getNodeProps("direct-cdn", "lane-1")}
            className={renderNodeClass("direct-cdn")}
          >
            <span className="font-title text-title-md text-on-surface">
              Tidal Direct CDN
            </span>
            <span className="font-body text-body-sm text-outline">
              FLAC / Hi-Res origin
            </span>
          </button>
        </div>
      </div>

      {/* Lane 2 & Lane 3 Pipelines */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        {/* Lane 2 */}
        <div
          className="flex flex-col gap-gutter-md p-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant transition-opacity duration-state-change ease-state-change"
          style={{
            opacity: effectiveLaneId && effectiveLaneId !== "lane-2" ? 0.45 : 1,
          }}
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-outline">
                Lane 2 · Dedicated
              </span>
              <span className="font-title text-title-md text-on-surface">
                NetEase Non-VIP
              </span>
            </div>
            <span
              className={`font-mono text-mono-sm tabular-nums ${neteaseMeta.textClass}`}
            >
              {formatLatency(neteaseRoute?.latencyMs)}
            </span>
          </div>

          <div className="hidden sm:grid sm:grid-cols-[1fr_auto_1fr] items-center gap-gutter-xs">
            <button
              type="button"
              {...getNodeProps("netease-provider", "lane-2")}
              className={renderNodeClass("netease-provider")}
            >
              <span className="font-title text-title-md text-on-surface">
                NetEase Non-VIP
              </span>
              <span className="font-body text-body-sm text-outline">
                {neteaseRoute?.mode === "custom-api"
                  ? "Custom API route"
                  : "Strict Non-VIP filter"}
              </span>
            </button>

            <FlowConnector
              orientation="horizontal"
              status={neteaseStatus}
              highlighted={effectiveLaneId === "lane-2"}
              gradientId="stitch-grad-netease"
              glowClass="pipeline-flow-netease"
            />

            <button
              type="button"
              {...getNodeProps("netease-cdn", "lane-2")}
              className={renderNodeClass("netease-cdn")}
            >
              <span className="font-title text-title-md text-on-surface">
                NetEase Direct CDN
              </span>
              <span className="font-body text-body-sm text-outline">
                FLAC / MP3 320kbps
              </span>
            </button>
          </div>

          <div className="flex flex-col items-stretch sm:hidden">
            <button
              type="button"
              {...getNodeProps("netease-provider", "lane-2")}
              className={renderNodeClass("netease-provider")}
            >
              <span className="font-title text-title-md text-on-surface">
                NetEase Non-VIP
              </span>
              <span className="font-body text-body-sm text-outline">
                {neteaseRoute?.mode === "custom-api"
                  ? "Custom API route"
                  : "Strict Non-VIP filter"}
              </span>
            </button>

            <FlowConnector
              orientation="vertical"
              status={neteaseStatus}
              highlighted={effectiveLaneId === "lane-2"}
              gradientId="stitch-grad-netease-v"
              glowClass="pipeline-flow-netease"
            />

            <button
              type="button"
              {...getNodeProps("netease-cdn", "lane-2")}
              className={renderNodeClass("netease-cdn")}
            >
              <span className="font-title text-title-md text-on-surface">
                NetEase Direct CDN
              </span>
              <span className="font-body text-body-sm text-outline">
                FLAC / MP3 320kbps
              </span>
            </button>
          </div>
        </div>

        {/* Lane 3 */}
        <div
          className="flex flex-col gap-gutter-md p-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant transition-opacity duration-state-change ease-state-change"
          style={{
            opacity: effectiveLaneId && effectiveLaneId !== "lane-3" ? 0.45 : 1,
          }}
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-outline">
                Lane 3 · Dedicated
              </span>
              <span className="font-title text-title-md text-on-surface">
                Internet Archive
              </span>
            </div>
            <span
              className={`font-mono text-mono-sm tabular-nums ${archiveMeta.textClass}`}
            >
              {formatLatency(archiveRoute?.latencyMs)}
            </span>
          </div>

          <div className="hidden sm:grid sm:grid-cols-[1fr_auto_1fr] items-center gap-gutter-xs">
            <button
              type="button"
              {...getNodeProps("archive-provider", "lane-3")}
              className={renderNodeClass("archive-provider")}
            >
              <span className="font-title text-title-md text-on-surface">
                Internet Archive
              </span>
              <span className="font-body text-body-sm text-outline">
                Archive.org metadata
              </span>
            </button>

            <FlowConnector
              orientation="horizontal"
              status={archiveStatus}
              highlighted={effectiveLaneId === "lane-3"}
              gradientId="stitch-grad-archive"
              glowClass="pipeline-flow-archive"
            />

            <button
              type="button"
              {...getNodeProps("archive-cdn", "lane-3")}
              className={renderNodeClass("archive-cdn")}
            >
              <span className="font-title text-title-md text-on-surface">
                Archive.org Direct CDN
              </span>
              <span className="font-body text-body-sm text-outline">
                24-bit FLAC / MP3 / Ogg
              </span>
            </button>
          </div>

          <div className="flex flex-col items-stretch sm:hidden">
            <button
              type="button"
              {...getNodeProps("archive-provider", "lane-3")}
              className={renderNodeClass("archive-provider")}
            >
              <span className="font-title text-title-md text-on-surface">
                Internet Archive
              </span>
              <span className="font-body text-body-sm text-outline">
                Archive.org metadata
              </span>
            </button>

            <FlowConnector
              orientation="vertical"
              status={archiveStatus}
              highlighted={effectiveLaneId === "lane-3"}
              gradientId="stitch-grad-archive-v"
              glowClass="pipeline-flow-archive"
            />

            <button
              type="button"
              {...getNodeProps("archive-cdn", "lane-3")}
              className={renderNodeClass("archive-cdn")}
            >
              <span className="font-title text-title-md text-on-surface">
                Archive.org Direct CDN
              </span>
              <span className="font-body text-body-sm text-outline">
                24-bit FLAC / MP3 / Ogg
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Node Inspector Bar */}
      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-variant"
      >
        <span
          id="pipeline-inspector-text"
          className="font-mono text-mono-sm text-on-surface-variant"
        >
          {renderInspectorSummary()}
        </span>
        <span
          className={`font-label text-label-sm tabular-nums shrink-0 ${lanesCountClass}`}
        >
          {operationalLanesCount}/3 Lanes Operational
        </span>
      </div>
    </section>
  );
}
