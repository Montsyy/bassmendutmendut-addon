"use client";

import Link from "next/link";
import {
  formatCheckedAt,
  formatLatency,
  formatQualityTier,
  getAccountStatusMeta,
} from "./health-utils";
import { IconActivity, IconGlobe, IconRefresh, IconShield } from "./icons";
import type { PublicStatusResponse } from "./types";

interface AccountPoolHealthProps {
  data: PublicStatusResponse | null;
  loading: boolean;
  selectedSlot: string | null;
  onSelectSlot: (slot: string | null) => void;
  onRefresh: () => void;
}

export function AccountPoolHealth({
  data,
  loading,
  selectedSlot,
  onSelectSlot,
  onRefresh,
}: AccountPoolHealthProps) {
  const accounts = data?.accounts ?? [];
  const checkedAtLabel = formatCheckedAt(data?.system.checkedAt);
  const activeSlotIndex = data?.pipeline.activeSlotIndex ?? null;

  return (
    <section
      aria-labelledby="account-pool-health-heading"
      className="card p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="account-pool-health-heading"
              className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              Account Pool Health
            </h2>
            {data && (
              <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {data.summary.healthyCount} / {data.summary.totalAccounts} Aktif
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Sanitized slot telemetry (60s edge cache, zero credentials exposed).
            Last checked:{" "}
            <span className="font-mono text-[var(--text-primary)]">
              {checkedAtLabel}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh public pool health"
          className="btn-admin-glow inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--accent-solid)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <IconRefresh
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          <span>{loading ? "Checking..." : "Refresh Pool"}</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-24 animate-pulse rounded bg-[var(--bg-surface-hover)]" />
                <div className="h-5 w-16 animate-pulse rounded-full bg-[var(--bg-surface-hover)]" />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="h-12 animate-pulse rounded-lg bg-[var(--bg-surface-hover)]" />
                <div className="h-12 animate-pulse rounded-lg bg-[var(--bg-surface-hover)]" />
                <div className="h-12 animate-pulse rounded-lg bg-[var(--bg-surface-hover)]" />
              </div>
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="mt-5 flex flex-col items-center justify-between gap-4 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 py-8 text-center sm:flex-row sm:text-left">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
              <IconActivity className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No Tidal accounts configured in pool
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                System status is currently Offline. Configure one or more Tidal
                accounts in the Admin panel to activate round-robin routing.
              </p>
            </div>
          </div>

          <Link
            href="/admin"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
          >
            <IconShield className="h-3.5 w-3.5" />
            <span>Admin Login</span>
          </Link>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {accounts.map((account, idx) => {
            const meta = getAccountStatusMeta(account.status);
            const isSelected = selectedSlot === account.slot;
            const isPrimary = idx === activeSlotIndex;
            const latencyPct =
              account.latencyMs && account.latencyMs > 0
                ? Math.min(100, Math.round((account.latencyMs / 1000) * 100))
                : 0;
            const dotGlow = meta.isActive
              ? "status-dot status-dot-ok"
              : meta.isWarning
                ? "status-dot status-dot-warn"
                : "status-dot status-dot-err";

            return (
              <div
                key={account.slot}
                onClick={() =>
                  onSelectSlot(isSelected ? null : account.slot)
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectSlot(isSelected ? null : account.slot);
                  }
                }}
                aria-pressed={isSelected}
                className={`cursor-pointer rounded-xl border p-4 transition-all ${
                  isSelected
                    ? "gradient-border-tidal bg-[var(--bg-surface)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {account.slot}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      <IconGlobe className="h-3 w-3 text-[var(--text-muted)]" />
                      {account.countryCode}
                    </span>
                    {isPrimary && (
                      <span className="rounded-md border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--status-ok-text)]">
                        Active Slot
                      </span>
                    )}
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${meta.badgeClass} ${
                      meta.isActive
                        ? "status-pill-gradient-ok"
                        : meta.isWarning
                          ? "status-pill-gradient-warn"
                          : "status-pill-gradient-err"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${meta.dotClass} ${dotGlow}`}
                      aria-hidden="true"
                    />
                    {meta.label}
                  </span>
                </div>

                <dl className="mt-3.5 grid grid-cols-3 gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)]/70 p-2.5">
                  <div>
                    <dt className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      Quality Tier
                    </dt>
                    <dd className="mt-0.5 truncate font-mono text-xs font-medium text-[var(--text-primary)]">
                      {formatQualityTier(account.tier)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      Latency
                    </dt>
                    <dd className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[var(--text-primary)]">
                      {formatLatency(account.latencyMs)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      Checked At
                    </dt>
                    <dd className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                      {checkedAtLabel}
                    </dd>
                  </div>
                </dl>

                <p className="mt-2.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {account.detail}
                </p>

                <div
                  className="latency-bar mt-3"
                  role="img"
                  aria-label={`Latensi ${account.slot}: ${formatLatency(account.latencyMs)}`}
                >
                  <div
                    className="latency-bar-fill"
                    style={{
                      width: `${latencyPct}%`,
                      background: "var(--grad-tidal)",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
