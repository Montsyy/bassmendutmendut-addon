"use client";

import { useMemo, useState } from "react";
import { formatLatency, getAccountStatusMeta } from "./health-utils";
import type {
  DedicatedRouteHealthStatus,
  PublicStatusResponse,
} from "./types";

interface TidalPipelineDiagramProps {
  data: PublicStatusResponse | null;
  loading: boolean;
  selectedSlot: string | null;
  onSelectSlot: (slot: string | null) => void;
}

function getLaneDotColor(status: DedicatedRouteHealthStatus | undefined): string {
  switch (status) {
    case "healthy":
      return "text-status-healthy";
    case "degraded":
      return "text-status-warning";
    case "offline":
    default:
      return "text-status-error";
  }
}

export function TidalPipelineDiagram({
  data,
  loading,
  selectedSlot,
  onSelectSlot,
}: TidalPipelineDiagramProps) {
  const [pipelineMode, setPipelineMode] = useState<"tidal" | "failover">("tidal");
  const [hoveredDetail, setHoveredDetail] = useState<string | null>(null);

  const accounts = useMemo(() => data?.accounts ?? [], [data]);
  const totalAccounts = data?.summary.totalAccounts ?? 0;
  const healthyAccounts = data?.summary.healthyCount ?? 0;
  const activeSlotIndex = data?.pipeline.activeSlotIndex ?? null;
  const region = data?.system.region ?? "sin1";
  const timeoutMs = data?.pipeline.timeoutMs ?? 4000;
  const avgLatency =
    data && totalAccounts > 0 ? formatLatency(data.summary.avgLatencyMs) : "--";

  const tidalLaneStatus: DedicatedRouteHealthStatus | undefined = !data
    ? undefined
    : data.system.status === "operational"
      ? "healthy"
      : data.system.status === "degraded"
        ? "degraded"
        : "offline";

  const neteaseRoute = data?.dedicatedRoutes?.netease;
  const archiveRoute = data?.dedicatedRoutes?.archive;

  const operationalLanesCount =
    (tidalLaneStatus === "healthy" || tidalLaneStatus === "degraded" ? 1 : 0) +
    (neteaseRoute?.status === "healthy" || neteaseRoute?.status === "degraded"
      ? 1
      : 0) +
    (archiveRoute?.status === "healthy" || archiveRoute?.status === "degraded"
      ? 1
      : 0);

  const defaultInspectorText = useMemo(() => {
    if (pipelineMode === "failover") {
      return `Failover P2 Aktif: NetEase Non-VIP → Direct CDN (${formatLatency(
        neteaseRoute?.latencyMs
      )})`;
    }
    if (selectedSlot) {
      const found = accounts.find((acc) => acc.slot === selectedSlot);
      if (found) {
        return `${found.slot} ${found.countryCode} · ${
          found.tier ?? found.detail
        } · ${formatLatency(found.latencyMs)}`;
      }
    }
    if (accounts.length > 0) {
      const nextIdx = activeSlotIndex ?? 0;
      const nextSlot = accounts[nextIdx] ?? accounts[0];
      return `${nextSlot.slot} ${nextSlot.countryCode} · Next · ${formatLatency(
        nextSlot.latencyMs
      )} · ${nextSlot.tier ?? nextSlot.detail}`;
    }
    return "Klik salah satu node untuk memeriksa detail latensi dan status jalur.";
  }, [accounts, activeSlotIndex, neteaseRoute?.latencyMs, pipelineMode, selectedSlot]);

  const inspectorText = hoveredDetail ?? defaultInspectorText;

  return (
    <section
      aria-labelledby="pipeline-heading"
      className="p-5 sm:p-6 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2
              id="pipeline-heading"
              className="font-headline text-[15px] leading-[22px] font-semibold tracking-[-0.01em] text-on-surface"
            >
              Multi-Lane Direct Pipeline
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant font-mono text-[11px] font-medium text-on-surface-variant">
              {region}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-medium ${
                operationalLanesCount === 3
                  ? "bg-status-healthy/15 text-status-healthy"
                  : operationalLanesCount > 0
                    ? "bg-status-warning/15 text-status-warning"
                    : "bg-status-error/15 text-status-error"
              }`}
            >
              {loading && !data
                ? "Probing..."
                : `${operationalLanesCount}/3 Operational`}
            </span>
          </div>
          <p className="font-body text-[13px] text-on-surface-variant mt-0.5">
            Topologi sinyal paralel dari BitChord ke 3 jalur CDN upstream.
          </p>
        </div>

        <div
          role="group"
          aria-label="Simulasi mode pipeline"
          className="inline-flex items-center p-1 rounded-md bg-surface-container border border-outline-variant gap-1 self-start shrink-0"
        >
          <button
            type="button"
            onClick={() => {
              setPipelineMode("tidal");
              setHoveredDetail(null);
            }}
            className={`h-7 px-2.5 rounded-md font-mono text-[11px] font-medium whitespace-nowrap transition-colors duration-state-change ${
              pipelineMode === "tidal"
                ? "bg-primary text-on-primary"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            Tidal Active
          </button>
          <button
            type="button"
            onClick={() => {
              setPipelineMode("failover");
              setHoveredDetail(null);
            }}
            className={`h-7 px-2.5 rounded-md font-mono text-[11px] font-medium whitespace-nowrap transition-colors duration-state-change ${
              pipelineMode === "failover"
                ? "bg-primary text-on-primary"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            Failover P2
          </button>
        </div>
      </div>

      {/* Desktop Multi-Stage SVG Cubic Bezier Signal Matrix */}
      <div className="p-4 rounded-xl bg-surface-container border border-border-strong flex flex-col gap-3 overflow-hidden">
        <div className="hidden md:grid grid-cols-[90px_24px_98px_32px_minmax(0,1fr)] items-center">
          {/* Stage 1: Ingress */}
          <button
            type="button"
            onClick={() =>
              setHoveredDetail("BitChord Client · /manifest.json · Parallel Query")
            }
            onMouseEnter={() =>
              setHoveredDetail("BitChord Client · /manifest.json · Parallel Query")
            }
            onMouseLeave={() => setHoveredDetail(null)}
            className="p-3 rounded-md bg-surface-container-low border border-border-strong text-left hover:border-primary transition-colors duration-state-change"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-mono text-[11px] font-medium uppercase text-primary">
                Ingress
              </span>
              <span className="w-2 h-2 rounded-full bg-primary" />
            </div>
            <div className="font-title text-[14px] font-semibold text-on-surface">
              BitChord
            </div>
            <div className="font-mono text-[11px] text-on-surface-variant">
              Manifest
            </div>
          </button>

          {/* Connector 1 -> 2 */}
          <div className="h-12 w-full flex items-center" aria-hidden="true">
            <svg viewBox="0 0 32 48" className="w-full h-full overflow-visible" fill="none">
              <path
                d="M 0 24 L 32 24"
                className="text-primary pipeline-active-path"
                stroke="currentColor"
                strokeWidth="2"
              />
              <circle cx="0" cy="24" r="3" className="fill-primary" />
              <circle cx="32" cy="24" r="3" className="fill-primary" />
            </svg>
          </div>

          {/* Stage 2: Edge Router */}
          <button
            type="button"
            onClick={() =>
              setHoveredDetail(
                `Vercel Edge (${region}) · Round-Robin + ${Math.round(
                  timeoutMs / 1000
                )}s Failover · 0-Byte Proxy`
              )
            }
            onMouseEnter={() =>
              setHoveredDetail(
                `Vercel Edge (${region}) · Round-Robin + ${Math.round(
                  timeoutMs / 1000
                )}s Failover · 0-Byte Proxy`
              )
            }
            onMouseLeave={() => setHoveredDetail(null)}
            className="p-3 rounded-md bg-surface-container-low border border-primary/60 text-left hover:border-primary transition-colors duration-state-change"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-mono text-[11px] font-medium uppercase text-tertiary">
                Router
              </span>
              <span className="font-mono text-[11px] text-on-surface-variant">
                {region}
              </span>
            </div>
            <div className="font-title text-[14px] font-semibold text-on-surface">
              Vercel Edge
            </div>
            <div className="font-mono text-[11px] text-on-surface-variant">
              {Math.round(timeoutMs / 1000)}s Failover
            </div>
          </button>

          {/* Fan-Out Cubic Bezier Connectors (Router -> 3 Lanes) */}
          <div className="h-[250px] w-full flex items-center" aria-hidden="true">
            <svg
              viewBox="0 0 44 250"
              className="w-full h-full overflow-visible"
              fill="none"
            >
              {/* Branch 3: Internet Archive */}
              <path
                d="M 0 125 C 22 125, 22 220, 44 220"
                className="text-border-strong"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              {/* Branch 2: NetEase */}
              <path
                d="M 0 125 C 22 125, 22 168, 44 168"
                className={
                  pipelineMode === "failover"
                    ? "text-primary pipeline-active-path"
                    : "text-border-strong"
                }
                stroke="currentColor"
                strokeWidth={pipelineMode === "failover" ? "2" : "1.5"}
                strokeDasharray={pipelineMode === "failover" ? undefined : "4 4"}
              />
              {/* Branch 1: Tidal Primary */}
              <path
                d="M 0 125 C 22 125, 22 62, 44 62"
                className={
                  pipelineMode === "tidal"
                    ? "text-primary pipeline-active-path"
                    : "text-border-strong"
                }
                stroke="currentColor"
                strokeWidth={pipelineMode === "tidal" ? "2" : "1.5"}
                strokeDasharray={pipelineMode === "tidal" ? undefined : "4 4"}
              />
              <circle cx="0" cy="125" r="3.5" className="fill-primary" />
              <circle
                cx="44"
                cy="62"
                r="3"
                className={
                  pipelineMode === "tidal" ? "fill-primary" : "fill-border-strong"
                }
              />
              <circle
                cx="44"
                cy="168"
                r={pipelineMode === "failover" ? "3" : "2.5"}
                className={
                  pipelineMode === "failover"
                    ? "fill-primary"
                    : "fill-border-strong"
                }
              />
              <circle cx="44" cy="220" r="2.5" className="fill-border-strong" />
            </svg>
          </div>

          {/* Stage 3: 3 Parallel Lanes + Direct CDN Targets */}
          <div className="flex flex-col gap-2 min-w-0">
            {/* Lane 1: Tidal Pool + Direct CDN */}
            <div
              className={`p-3 rounded-md bg-surface-container-low border flex flex-col gap-2 min-w-0 transition-colors duration-state-change ${
                pipelineMode === "tidal"
                  ? "border-primary/60"
                  : "border-outline-variant"
              }`}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="font-mono text-[11px] font-medium uppercase text-primary truncate">
                  Lane 1 · Tidal Pool ({healthyAccounts}/{totalAccounts})
                </span>
                <span className="font-mono text-[11px] text-tertiary shrink-0">
                  24-bit FLAC → CDN
                </span>
              </div>

              {accounts.length === 0 ? (
                <div className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant font-mono text-[11px] text-on-surface-variant">
                  {loading
                    ? "Memeriksa slot akun Tidal..."
                    : "Belum ada akun Tidal terkonfigurasi"}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {accounts.slice(0, 6).map((account, index) => {
                    const isSelected = selectedSlot === account.slot;
                    const isNext = activeSlotIndex === index;
                    const meta = getAccountStatusMeta(account.status);
                    return (
                      <button
                        key={account.slot}
                        type="button"
                        onClick={() => {
                          onSelectSlot(isSelected ? null : account.slot);
                          setHoveredDetail(
                            `${account.slot} ${account.countryCode} · ${
                              account.tier ?? account.detail
                            } · ${formatLatency(account.latencyMs)}`
                          );
                        }}
                        onMouseEnter={() =>
                          setHoveredDetail(
                            `${account.slot} ${account.countryCode} · ${
                              account.tier ?? account.detail
                            } · ${formatLatency(account.latencyMs)}`
                          )
                        }
                        onMouseLeave={() => setHoveredDetail(null)}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-md bg-surface-container border font-mono text-[11px] tabular-nums whitespace-nowrap transition-colors duration-state-change ${
                          isSelected || isNext
                            ? "border-primary/60 text-on-surface"
                            : "border-outline-variant text-on-surface-variant hover:border-border-strong"
                        }`}
                      >
                        <span className="truncate">
                          <span className={meta.dotClass.replace("bg-", "text-")}>
                            ●{" "}
                          </span>
                          #{index + 1} {isNext ? "Next" : account.countryCode}
                        </span>
                        <span>{formatLatency(account.latencyMs)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Lane 2: NetEase Non-VIP -> Direct CDN */}
            <button
              type="button"
              onClick={() =>
                setHoveredDetail(
                  `Lane 2 · NetEase Non-VIP → Direct CDN · ${
                    neteaseRoute?.detail ?? "Strict Non-VIP"
                  } · ${formatLatency(neteaseRoute?.latencyMs)}`
                )
              }
              onMouseEnter={() =>
                setHoveredDetail(
                  `Lane 2 · NetEase Non-VIP → Direct CDN · ${
                    neteaseRoute?.detail ?? "Strict Non-VIP"
                  } · ${formatLatency(neteaseRoute?.latencyMs)}`
                )
              }
              onMouseLeave={() => setHoveredDetail(null)}
              className={`px-3 py-2 rounded-md bg-surface-container-low border flex items-center justify-between gap-2 text-left transition-colors duration-state-change ${
                pipelineMode === "failover"
                  ? "border-primary"
                  : "border-outline-variant hover:border-primary/50"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[11px] uppercase text-on-surface-variant whitespace-nowrap">
                  L2
                </span>
                <span className="font-title text-[13px] font-semibold text-on-surface truncate">
                  NetEase Non-VIP
                </span>
                <span className="font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
                  → Direct CDN
                </span>
              </div>
              <span
                className={`font-mono text-[11px] tabular-nums whitespace-nowrap ${getLaneDotColor(
                  neteaseRoute?.status
                )}`}
              >
                {formatLatency(neteaseRoute?.latencyMs)}
              </span>
            </button>

            {/* Lane 3: Internet Archive -> Direct CDN */}
            <button
              type="button"
              onClick={() =>
                setHoveredDetail(
                  `Lane 3 · Internet Archive → Archive.org Direct CDN · ${
                    archiveRoute?.detail ?? "24-bit FLAC/Ogg"
                  } · ${formatLatency(archiveRoute?.latencyMs)}`
                )
              }
              onMouseEnter={() =>
                setHoveredDetail(
                  `Lane 3 · Internet Archive → Archive.org Direct CDN · ${
                    archiveRoute?.detail ?? "24-bit FLAC/Ogg"
                  } · ${formatLatency(archiveRoute?.latencyMs)}`
                )
              }
              onMouseLeave={() => setHoveredDetail(null)}
              className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between gap-2 text-left hover:border-primary/50 transition-colors duration-state-change"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[11px] uppercase text-on-surface-variant whitespace-nowrap">
                  L3
                </span>
                <span className="font-title text-[13px] font-semibold text-on-surface truncate">
                  Internet Archive
                </span>
                <span className="font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
                  → Archive CDN
                </span>
              </div>
              <span
                className={`font-mono text-[11px] tabular-nums whitespace-nowrap ${getLaneDotColor(
                  archiveRoute?.status
                )}`}
              >
                {formatLatency(archiveRoute?.latencyMs)}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Pipeline Stack */}
        <div className="flex md:hidden flex-col gap-2">
          <div className="p-3 rounded-md bg-surface-container-low border border-primary/60 flex items-center justify-between">
            <span className="font-title text-[13px] font-semibold text-on-surface">
              Lane 1 · Tidal Pool ({healthyAccounts}/{totalAccounts})
            </span>
            <span
              className={`font-mono text-[11px] tabular-nums ${getLaneDotColor(
                tidalLaneStatus
              )}`}
            >
              {avgLatency}
            </span>
          </div>
          <div className="p-3 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between">
            <span className="font-title text-[13px] font-semibold text-on-surface">
              Lane 2 · NetEase Non-VIP
            </span>
            <span
              className={`font-mono text-[11px] tabular-nums ${getLaneDotColor(
                neteaseRoute?.status
              )}`}
            >
              {formatLatency(neteaseRoute?.latencyMs)}
            </span>
          </div>
          <div className="p-3 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between">
            <span className="font-title text-[13px] font-semibold text-on-surface">
              Lane 3 · Internet Archive
            </span>
            <span
              className={`font-mono text-[11px] tabular-nums ${getLaneDotColor(
                archiveRoute?.status
              )}`}
            >
              {formatLatency(archiveRoute?.latencyMs)}
            </span>
          </div>
        </div>
      </div>

      {/* Node Inspector Readout */}
      <div className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between gap-2 font-mono text-[11px]">
        <span className="text-on-surface-variant truncate">
          Fokus node: {inspectorText}
        </span>
        <span className="text-primary shrink-0">1 Unified Manifest</span>
      </div>
    </section>
  );
}
