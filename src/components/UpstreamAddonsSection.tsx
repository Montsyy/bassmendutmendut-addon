"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  IconActivity,
  IconAlertCircle,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconRefresh,
  IconRoute,
  IconTrash,
  IconZap,
} from "./icons";
import type {
  DiscoveredUpstream,
  UpstreamAddon,
  UpstreamTestResult,
} from "./types";

interface UpstreamAddonsSectionProps {
  adminPassword: string;
}

interface UpstreamsGetResponse {
  ok?: boolean;
  upstreams?: UpstreamAddon[];
  source?: "vercel" | "env";
  error?: string;
  message?: string;
}

interface UpstreamsDiscoverResponse {
  ok?: boolean;
  discovered?: DiscoveredUpstream[];
  totalExtracted?: number;
  error?: string;
  message?: string;
}

interface UpstreamsSaveResponse {
  ok?: boolean;
  message?: string;
  deploymentUrl?: string;
  upstreams?: UpstreamAddon[];
  error?: string;
  fallbackJson?: string;
}

interface UpstreamsTestResponse {
  ok?: boolean;
  results?: UpstreamTestResult[];
  checkedAt?: string;
  error?: string;
  message?: string;
}

function normalizeBaseUrlKey(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

function maskUpstreamUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname;
    const maskedHost =
      host.length <= 6
        ? "•••"
        : `${host.slice(0, 3)}•••${host.slice(host.length - 4)}`;
    const pathSegments = parsed.pathname.split("/").filter(Boolean);
    const maskedPath =
      pathSegments.length > 0 ? `/•••/${pathSegments.length}seg` : "";
    return `${parsed.protocol}//${maskedHost}${maskedPath}`;
  } catch {
    return trimmed.length > 16
      ? `${trimmed.slice(0, 8)}••••••${trimmed.slice(-4)}`
      : "••••••••";
  }
}

function reindexPriorities(list: UpstreamAddon[]): UpstreamAddon[] {
  return list.map((item, idx) => ({
    ...item,
    priority: idx + 1,
  }));
}

function getUpstreamStatusMeta(status?: UpstreamAddon["lastStatus"]): {
  label: string;
  classes: string;
  dotClass: string;
} {
  if (status === "healthy") {
    return {
      label: "Aktif",
      classes:
        "bg-[var(--status-ok-bg)] text-[var(--status-ok-text)] border-[var(--status-ok-border)]",
      dotClass: "bg-emerald-500",
    };
  }
  if (status === "unreachable") {
    return {
      label: "Unreachable",
      classes:
        "bg-[var(--status-err-bg)] text-[var(--status-err-text)] border-[var(--status-err-border)]",
      dotClass: "bg-red-500",
    };
  }
  return {
    label: "Belum dicek",
    classes:
      "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
    dotClass: "bg-[var(--text-muted)]",
  };
}

export function UpstreamAddonsSection({
  adminPassword,
}: UpstreamAddonsSectionProps) {
  const [upstreams, setUpstreams] = useState<UpstreamAddon[]>([]);
  const [source, setSource] = useState<"vercel" | "env" | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [listError, setListError] = useState<string | null>(null);

  const [rawInput, setRawInput] = useState<string>("");
  const [discoverLoading, setDiscoverLoading] = useState<boolean>(false);
  const [discoverSummary, setDiscoverSummary] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [saveLoading, setSaveLoading] = useState<boolean>(false);
  const [saveResult, setSaveResult] = useState<{
    ok: boolean;
    message: string;
    deploymentUrl?: string;
    fallbackJson?: string;
  } | null>(null);
  const [fallbackCopied, setFallbackCopied] = useState<boolean>(false);

  const [testLoading, setTestLoading] = useState<boolean>(false);
  const [autoCheckEnabled, setAutoCheckEnabled] = useState<boolean>(true);
  const [lastTestedAt, setLastTestedAt] = useState<string | null>(null);
  const [testResultsById, setTestResultsById] = useState<
    Record<string, UpstreamTestResult>
  >({});
  const upstreamsRef = useRef<UpstreamAddon[]>(upstreams);

  useEffect(() => {
    upstreamsRef.current = upstreams;
  }, [upstreams]);

  const loadUpstreams = useCallback(async () => {
    if (!adminPassword) return;
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch("/api/admin/upstreams", {
        headers: {
          "x-admin-password": adminPassword,
        },
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as UpstreamsGetResponse;
      if (!res.ok || !data.ok) {
        setListError(
          data.message ||
            data.error ||
            `Gagal memuat daftar upstream (${res.status}).`
        );
        return;
      }
      const sorted = [...(data.upstreams ?? [])].sort(
        (a, b) => a.priority - b.priority
      );
      setUpstreams(reindexPriorities(sorted));
      setSource(data.source ?? null);
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : "Tidak dapat menghubungi endpoint upstream."
      );
    } finally {
      setLoadingList(false);
    }
  }, [adminPassword]);

  useEffect(() => {
    if (!adminPassword) return;
    let cancelled = false;

    const run = async () => {
      try {
        const res = await fetch("/api/admin/upstreams", {
          headers: {
            "x-admin-password": adminPassword,
          },
          cache: "no-store",
        });
        const data = (await res
          .json()
          .catch(() => ({}))) as UpstreamsGetResponse;
        if (cancelled) return;
        if (!res.ok || !data.ok) {
          setListError(
            data.message ||
              data.error ||
              `Gagal memuat daftar upstream (${res.status}).`
          );
          return;
        }
        const sorted = [...(data.upstreams ?? [])].sort(
          (a, b) => a.priority - b.priority
        );
        setUpstreams(reindexPriorities(sorted));
        setSource(data.source ?? null);
        setListError(null);
      } catch (err) {
        if (cancelled) return;
        setListError(
          err instanceof Error
            ? err.message
            : "Tidak dapat menghubungi endpoint upstream."
        );
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [adminPassword]);

  const runUpstreamTests = useCallback(
    async (targetUpstreams?: UpstreamAddon[]) => {
      if (!adminPassword) return;
      const listToTest = targetUpstreams ?? upstreamsRef.current;
      if (listToTest.length === 0) return;

      setTestLoading(true);
      try {
        const res = await fetch("/api/admin/upstreams/test", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-password": adminPassword,
          },
          cache: "no-store",
          body: JSON.stringify({
            upstreams: reindexPriorities(listToTest),
            testSearch: true,
          }),
        });
        const data = (await res
          .json()
          .catch(() => ({}))) as UpstreamsTestResponse;
        if (!res.ok || !data.ok || !Array.isArray(data.results)) {
          return;
        }

        const resultMap: Record<string, UpstreamTestResult> = {};
        for (const item of data.results) {
          resultMap[item.id] = item;
        }
        setTestResultsById(resultMap);
        setLastTestedAt(data.checkedAt ?? new Date().toISOString());

        setUpstreams((prev) =>
          prev.map((addon) => {
            const matched = resultMap[addon.id];
            if (!matched) return addon;
            return {
              ...addon,
              lastStatus: matched.status,
              latencyMs: matched.latencyMs,
              version: matched.version ?? addon.version ?? null,
            };
          })
        );
      } catch {
        // silent background check failure
      } finally {
        setTestLoading(false);
      }
    },
    [adminPassword]
  );

  useEffect(() => {
    if (!adminPassword || !autoCheckEnabled) return;
    const timer = setInterval(() => {
      if (upstreamsRef.current.length > 0) {
        void runUpstreamTests();
      }
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, [adminPassword, autoCheckEnabled, runUpstreamTests]);

  const handleDiscoverAndAdd = async () => {
    if (!adminPassword || !rawInput.trim()) return;
    setDiscoverLoading(true);
    setDiscoverSummary(null);
    try {
      const res = await fetch("/api/admin/upstreams/discover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        cache: "no-store",
        body: JSON.stringify({ rawInput }),
      });

      const data = (await res
        .json()
        .catch(() => ({}))) as UpstreamsDiscoverResponse;

      if (!res.ok || !data.ok) {
        setDiscoverSummary({
          ok: false,
          text:
            data.message ||
            data.error ||
            `Deteksi upstream gagal (${res.status}).`,
        });
        return;
      }

      const discovered = data.discovered ?? [];
      if (discovered.length === 0) {
        setDiscoverSummary({
          ok: false,
          text: "Tidak ada URL addon valid yang terdeteksi dari input.",
        });
        return;
      }

      const existingKeys = new Set(
        upstreams.map((item) => normalizeBaseUrlKey(item.baseUrl))
      );

      let addedCount = 0;
      let duplicateCount = 0;
      const newItems: UpstreamAddon[] = [];

      for (const candidate of discovered) {
        const key = normalizeBaseUrlKey(candidate.baseUrl);
        if (!key || existingKeys.has(key)) {
          duplicateCount += 1;
          continue;
        }
        existingKeys.add(key);
        addedCount += 1;
        newItems.push({
          id: candidate.id,
          label: candidate.label,
          baseUrl: candidate.baseUrl,
          enabled: candidate.enabled,
          supportsSearch: candidate.supportsSearch,
          priority: upstreams.length + newItems.length + 1,
          version: candidate.version ?? null,
          lastStatus: candidate.lastStatus ?? "unknown",
          latencyMs: candidate.latencyMs ?? null,
        });
      }

      if (newItems.length > 0) {
        setUpstreams((prev) => reindexPriorities([...prev, ...newItems]));
      }

      setDiscoverSummary({
        ok: true,
        text: `${addedCount} addon ditambahkan, ${duplicateCount} duplikat`,
      });
      setRawInput("");
    } catch (err) {
      setDiscoverSummary({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "Gagal menghubungi endpoint discover upstream.",
      });
    } finally {
      setDiscoverLoading(false);
    }
  };

  const handleLabelChange = (id: string, label: string) => {
    setUpstreams((prev) =>
      prev.map((item) => (item.id === id ? { ...item, label } : item))
    );
  };

  const handleToggleEnabled = (id: string) => {
    setUpstreams((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, enabled: !item.enabled } : item
      )
    );
  };

  const handleToggleSupportsSearch = (id: string) => {
    setUpstreams((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, supportsSearch: !item.supportsSearch }
          : item
      )
    );
  };

  const handleMovePriority = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= upstreams.length) return;
    setUpstreams((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return reindexPriorities(next);
    });
  };

  const handleRemove = (id: string) => {
    setUpstreams((prev) =>
      reindexPriorities(prev.filter((item) => item.id !== id))
    );
  };

  const handleToggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveAndRedeploy = async () => {
    if (!adminPassword) return;
    setSaveLoading(true);
    setSaveResult(null);
    setFallbackCopied(false);

    try {
      const payload = {
        upstreams: reindexPriorities(upstreams),
      };

      const res = await fetch("/api/admin/upstreams", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        cache: "no-store",
        body: JSON.stringify(payload),
      });

      const data = (await res
        .json()
        .catch(() => ({}))) as UpstreamsSaveResponse;

      if (!res.ok || !data.ok) {
        setSaveResult({
          ok: false,
          message:
            data.message ||
            data.error ||
            `Gagal menyimpan UPSTREAM_ADDONS ke Vercel (${res.status}).`,
          fallbackJson: data.fallbackJson,
        });
        return;
      }

      if (Array.isArray(data.upstreams)) {
        setUpstreams(reindexPriorities(data.upstreams));
      }

      setSaveResult({
        ok: true,
        message:
          data.message ||
          "UPSTREAM_ADDONS berhasil disimpan dan redeploy Vercel telah dipicu.",
        deploymentUrl: data.deploymentUrl,
        fallbackJson: data.fallbackJson,
      });
    } catch (err) {
      setSaveResult({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : "Tidak dapat menghubungi endpoint simpan upstream.",
      });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleCopyFallbackJson = async () => {
    const content = saveResult?.fallbackJson;
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setFallbackCopied(true);
      setTimeout(() => setFallbackCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section
      aria-labelledby="upstream-addons-heading"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <IconRoute className="h-4 w-4 text-[var(--accent-solid)]" />
            <h2
              id="upstream-addons-heading"
              className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              Fallback Addons (Upstream)
            </h2>
            <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              {upstreams.length} addon
            </span>
            {source && (
              <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                source: {source}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Tempel URL addon cadangan untuk waterfall failover otomatis saat
            Jalur utama Tidal gagal. URL upstream hanya tampil untuk admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runUpstreamTests()}
            disabled={testLoading || upstreams.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] disabled:opacity-50"
          >
            <IconActivity
              className={`h-3.5 w-3.5 ${testLoading ? "animate-pulse" : ""}`}
            />
            <span>{testLoading ? "Menguji..." : "Test Semua Upstream"}</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoCheckEnabled((prev) => !prev)}
            aria-pressed={autoCheckEnabled}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              autoCheckEnabled
                ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]"
            }`}
          >
            <span>Auto-Cek 60d: {autoCheckEnabled ? "On" : "Off"}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadUpstreams()}
            disabled={loadingList}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] disabled:opacity-50"
          >
            <IconRefresh
              className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`}
            />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {lastTestedAt && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
          <span>
            Terakhir diuji:{" "}
            {new Date(lastTestedAt).toLocaleTimeString("id-ID")}
          </span>
          <span>
            {autoCheckEnabled
              ? "Auto-Cek 60d aktif"
              : "Auto-Cek 60d nonaktif"}
          </span>
        </div>
      )}

      {/* Copy-Paste Instan Box */}
      <div className="mt-4 space-y-3">
        <div>
          <label
            htmlFor="upstream-copy-paste-input"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Textarea Copy-Paste Instan
          </label>
          <textarea
            id="upstream-copy-paste-input"
            rows={4}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={
              "Tempel 1 atau banyak URL addon sekaligus (dengan atau tanpa /manifest.json, daftar bernomor, dll.):\n1. https://radha.example.com/tidal/manifest.json\n2. https://fallback-music.example.org/qobuz\nhttps://addon-lain.example.net/"
            }
            className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-solid)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void handleDiscoverAndAdd()}
            disabled={discoverLoading || !rawInput.trim()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--accent-solid)] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <IconZap
              className={`h-3.5 w-3.5 ${discoverLoading ? "animate-pulse" : ""}`}
            />
            <span>
              {discoverLoading ? "Mendeteksi..." : "Deteksi & Tambahkan"}
            </span>
          </button>

          {discoverSummary && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
                discoverSummary.ok
                  ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-text)]"
                  : "border-[var(--status-err-border)] bg-[var(--status-err-bg)] text-[var(--status-err-text)]"
              }`}
            >
              {discoverSummary.ok ? (
                <IconCheck className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <IconAlertCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{discoverSummary.text}</span>
            </div>
          )}
        </div>
      </div>

      {listError && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-2.5 text-xs text-[var(--status-err-text)]">
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{listError}</span>
        </div>
      )}

      {/* Upstream Addons List */}
      <div className="mt-5 space-y-2.5">
        {loadingList && upstreams.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-6 text-center text-xs text-[var(--text-secondary)]">
            Memuat daftar upstream...
          </div>
        ) : upstreams.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-6 text-center text-xs text-[var(--text-secondary)]">
            Belum ada upstream addon. Tempel satu atau beberapa URL di atas lalu
            klik Deteksi &amp; Tambahkan.
          </div>
        ) : (
          upstreams.map((addon, index) => {
            const statusMeta = getUpstreamStatusMeta(addon.lastStatus);
            const isRevealed = Boolean(revealedIds[addon.id]);
            const isCopied = copiedId === addon.id;

            return (
              <div
                key={addon.id}
                className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 transition-opacity ${
                  addon.enabled ? "opacity-100" : "opacity-65"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  {/* Left: Priority number + inline-editable label + masked URL */}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 min-w-[26px] items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                        #{index + 1}
                      </span>
                      <input
                        type="text"
                        value={addon.label}
                        onChange={(e) =>
                          handleLabelChange(addon.id, e.target.value)
                        }
                        aria-label={`Label upstream ${index + 1}`}
                        className="min-w-[160px] flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-solid)] focus:outline-none sm:max-w-xs"
                      />
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${statusMeta.classes}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                        />
                        <span>{statusMeta.label}</span>
                        {addon.latencyMs !== null &&
                          addon.latencyMs !== undefined && (
                            <span className="opacity-80">
                              {addon.latencyMs} ms
                            </span>
                          )}
                      </span>
                      {addon.version && (
                        <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                          v{addon.version}
                        </span>
                      )}
                      {testResultsById[addon.id]?.searchOk !== undefined && (
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                            testResultsById[addon.id]?.searchOk
                              ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-text)]"
                              : "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]"
                          }`}
                        >
                          Search:{" "}
                          {testResultsById[addon.id]?.searchOk ? "OK" : "Fail"}
                        </span>
                      )}
                      {testResultsById[addon.id]?.circuitOpen && (
                        <span className="rounded border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--status-warn-text)]">
                          Circuit Open
                        </span>
                      )}
                    </div>

                    {/* Admin-only masked/compact URL preview with show/hide & copy */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <code className="max-w-full truncate rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[11px] text-[var(--text-secondary)]">
                        {isRevealed
                          ? addon.baseUrl
                          : maskUpstreamUrl(addon.baseUrl)}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleToggleReveal(addon.id)}
                        title={isRevealed ? "Sembunyikan URL" : "Tampilkan URL"}
                        aria-label={
                          isRevealed ? "Sembunyikan URL" : "Tampilkan URL"
                        }
                        className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                      >
                        {isRevealed ? (
                          <IconEyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <IconEye className="h-3.5 w-3.5" />
                        )}
                        <span>{isRevealed ? "Hide" : "Show"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyUrl(addon.id, addon.baseUrl)
                        }
                        title="Salin URL upstream"
                        aria-label="Salin URL upstream"
                        className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                      >
                        {isCopied ? (
                          <>
                            <IconCheck className="h-3.5 w-3.5 text-emerald-500" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <IconCopy className="h-3.5 w-3.5" />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Right: Toggles, Priority Up/Down, Delete */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(addon.id)}
                      aria-pressed={addon.enabled}
                      className={`inline-flex h-8 items-center rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
                        addon.enabled
                          ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-text)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                      }`}
                    >
                      {addon.enabled ? "Enabled" : "Disabled"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleSupportsSearch(addon.id)}
                      aria-pressed={addon.supportsSearch}
                      className={`inline-flex h-8 items-center rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
                        addon.supportsSearch
                          ? "border-[var(--accent-solid)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                      }`}
                    >
                      Fallback Search: {addon.supportsSearch ? "On" : "Off"}
                    </button>

                    <div className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                      <button
                        type="button"
                        onClick={() => handleMovePriority(index, -1)}
                        disabled={index === 0}
                        title="Naik Prioritas"
                        aria-label="Naik Prioritas"
                        className="inline-flex h-8 w-8 items-center justify-center border-r border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-35"
                      >
                        <IconArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMovePriority(index, 1)}
                        disabled={index === upstreams.length - 1}
                        title="Turun Prioritas"
                        aria-label="Turun Prioritas"
                        className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-35"
                      >
                        <IconArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemove(addon.id)}
                      title="Hapus upstream"
                      aria-label="Hapus upstream"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--status-err-text)] transition-colors hover:bg-[var(--status-err-bg)]"
                    >
                      <IconTrash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Save & Redeploy to Vercel Footer */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
        <p className="text-xs text-[var(--text-secondary)]">
          Simpan urutan prioritas dan konfigurasi ke{" "}
          <code className="font-mono text-[var(--text-primary)]">
            UPSTREAM_ADDONS
          </code>{" "}
          di Vercel lalu picu redeploy.
        </p>
        <button
          type="button"
          onClick={() => void handleSaveAndRedeploy()}
          disabled={saveLoading}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] disabled:opacity-60"
        >
          <IconRefresh
            className={`h-3.5 w-3.5 ${saveLoading ? "animate-spin" : ""}`}
          />
          <span>
            {saveLoading ? "Menyimpan..." : "Simpan & Redeploy ke Vercel"}
          </span>
        </button>
      </div>

      {saveResult && (
        <div
          className={`mt-4 space-y-2 rounded-lg border px-4 py-3 text-xs ${
            saveResult.ok
              ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-text)]"
              : "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]"
          }`}
        >
          <div className="flex items-start gap-2">
            {saveResult.ok ? (
              <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="space-y-1">
              <p className="font-medium">{saveResult.message}</p>
              {saveResult.deploymentUrl && (
                <a
                  href={saveResult.deploymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  <span>Lihat Deployment</span>
                  <IconExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {saveResult.fallbackJson && (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-medium">
                  Salin nilai UPSTREAM_ADDONS JSON secara manual:
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyFallbackJson()}
                  className="inline-flex items-center gap-1 rounded border border-current px-2 py-1 text-[11px] font-medium"
                >
                  {fallbackCopied ? (
                    <>
                      <IconCheck className="h-3 w-3" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <IconCopy className="h-3 w-3" />
                      <span>Salin JSON</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="max-h-40 overflow-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                {saveResult.fallbackJson}
              </pre>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
