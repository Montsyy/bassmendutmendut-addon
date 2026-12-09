"use client";

import Link from "next/link";
import {
  formatCheckedAt,
  formatLatency,
  formatQualityTier,
  getAccountStatusMeta,
} from "./health-utils";
import { IconActivity, IconAdmin, IconRefresh } from "./icons";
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
  const healthyCount = data?.summary.healthyCount ?? 0;
  const totalAccounts = data?.summary.totalAccounts ?? 0;

  return (
    <section
      aria-labelledby="pool-heading"
      className="flex flex-col gap-gutter-lg p-gutter-lg rounded-lg bg-surface-container-low border border-outline-variant"
    >
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2
              id="pool-heading"
              className="font-headline text-headline-md text-on-surface"
            >
              Account Pool Health
            </h2>
            <span
              role="status"
              className="inline-flex items-center justify-center px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm tabular-nums"
            >
              {data ? `${healthyCount} / ${totalAccounts} Aktif` : "--"}
            </span>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
            Telemetri slot tersanitasi (60s edge cache, tanpa kredensial).
            Terakhir diperiksa:{" "}
            <span className="font-mono text-on-surface font-medium">
              {checkedAtLabel}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh public pool health"
          className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60 font-label text-label-lg"
        >
          <IconRefresh
            className={`h-4 w-4 text-primary ${loading ? "animate-spin" : ""}`}
          />
          <span>{loading ? "Memeriksa..." : "Refresh Pool"}</span>
        </button>
      </header>

      {loading && !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-stretch">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="flex flex-col gap-gutter-md p-gutter-lg rounded-md bg-surface-container border border-outline-variant"
            >
              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="h-5 w-24 animate-pulse rounded bg-surface-container-high" />
                <div className="h-6 w-16 animate-pulse rounded-full bg-surface-container-high" />
              </div>
              <div className="grid grid-cols-3 gap-gutter-md pt-gutter-sm border-t border-outline-variant">
                <div className="h-10 animate-pulse rounded bg-surface-container-high" />
                <div className="h-10 animate-pulse rounded bg-surface-container-high" />
                <div className="h-10 animate-pulse rounded bg-surface-container-high" />
              </div>
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-gutter-md rounded-md border border-dashed border-outline-variant bg-surface-container p-gutter-lg text-center sm:text-left">
          <div className="flex items-start gap-gutter-md">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-outline-variant bg-surface-container-low text-outline">
              <IconActivity className="h-5 w-5" />
            </span>
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-title text-title-md text-on-surface">
                Belum ada akun Tidal terkonfigurasi di pool
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Status sistem saat ini Offline. Tambahkan satu atau lebih akun
                Tidal di Workspace Admin untuk mengaktifkan routing round-robin.
              </p>
            </div>
          </div>

          <Link
            href="/admin"
            className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center justify-center gap-gutter-sm rounded-md bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-opacity duration-state-change ease-state-change"
          >
            <IconAdmin className="h-4 w-4" />
            <span>Buka Admin</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-stretch">
          {accounts.map((account, idx) => {
            const meta = getAccountStatusMeta(account.status);
            const isSelected = selectedSlot === account.slot;
            const isPrimary = idx === activeSlotIndex;

            return (
              <button
                key={account.slot}
                type="button"
                onClick={() => onSelectSlot(isSelected ? null : account.slot)}
                aria-pressed={isSelected}
                className={`text-left h-full flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-md border transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isSelected
                    ? "bg-surface-container-high border-primary ring-1 ring-primary/40"
                    : "bg-surface-container border-outline-variant hover:bg-surface-container-high"
                }`}
              >
                <header className="flex w-full items-center justify-between gap-gutter-sm">
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <h3 className="font-title text-title-md text-on-surface">
                      {account.slot}
                    </h3>
                    <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-md bg-surface-container-high text-on-surface-variant">
                      {account.countryCode}
                    </span>
                    {isPrimary && (
                      <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-md bg-secondary-container text-on-secondary-container">
                        Active Slot
                      </span>
                    )}
                  </div>
                  <span
                    role="status"
                    className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full shrink-0 font-label text-label-sm ${meta.badgeClass}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${meta.dotClass}`}
                      aria-hidden="true"
                    />
                    <span>{meta.label}</span>
                  </span>
                </header>

                <dl className="grid grid-cols-3 gap-gutter-md pt-gutter-sm border-t border-outline-variant w-full">
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <dt className="font-label text-label-sm uppercase text-outline">
                      Quality Tier
                    </dt>
                    <dd className="font-body text-body-sm text-on-surface font-medium truncate">
                      {formatQualityTier(account.tier)}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <dt className="font-label text-label-sm uppercase text-outline">
                      Latency
                    </dt>
                    <dd className="font-mono text-mono-md text-on-surface tabular-nums">
                      {formatLatency(account.latencyMs)}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <dt className="font-label text-label-sm uppercase text-outline">
                      Checked At
                    </dt>
                    <dd className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                      {checkedAtLabel}
                    </dd>
                  </div>
                </dl>

                <p className="font-mono text-mono-sm text-outline truncate w-full">
                  {account.detail}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
