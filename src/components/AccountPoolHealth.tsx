"use client";

import Link from "next/link";
import {
  formatCheckedAt,
  formatLatency,
  getAccountStatusMeta,
} from "./health-utils";
import { IconActivity, IconAdmin, IconRefresh } from "./icons";
import type { PublicStatusResponse } from "./types";

interface AccountPoolHealthProps {
  data: PublicStatusResponse | null;
  loading: boolean;
  onRefresh: () => void;
  selectedSlot: string | null;
  onSelectSlot: (slot: string | null) => void;
}

export function AccountPoolHealth({
  data,
  loading,
  onRefresh,
  selectedSlot,
  onSelectSlot,
}: AccountPoolHealthProps) {
  const accounts = data?.accounts ?? [];
  const activeSlotIndex = data?.pipeline.activeSlotIndex ?? null;
  const checkedAt = formatCheckedAt(data?.system.checkedAt);

  return (
    <section
      aria-labelledby="pool-heading"
      className="p-5 sm:p-6 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="pool-heading"
            className="font-headline text-[15px] leading-[22px] font-semibold tracking-[-0.01em] text-on-surface"
          >
            Account Pool Health
          </h2>
          <p className="font-mono text-[11px] font-medium tabular-nums text-on-surface-variant mt-0.5">
            Cache 60s · Checked {checkedAt}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh Pool"
          className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-surface-container border border-outline-variant text-on-surface hover:border-border-strong transition-colors duration-state-change disabled:cursor-not-allowed disabled:opacity-60"
        >
          <IconRefresh
            className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      {loading && accounts.length === 0 ? (
        <div className="flex flex-col gap-2">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-md border border-outline-variant bg-surface-container"
            />
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-md border border-dashed border-outline-variant bg-surface-container p-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-outline-variant bg-surface-container-low text-on-surface-variant">
              <IconActivity className="h-4 w-4" />
            </span>
            <p className="font-body text-[13px] text-on-surface-variant">
              Belum ada akun Tidal terkonfigurasi.
            </p>
          </div>
          <Link
            href="/admin"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary text-on-primary hover:bg-accent-primary-hover px-3 font-body text-[12px] font-semibold transition-colors duration-state-change"
          >
            <IconAdmin className="h-4 w-4" />
            <span>Buka Admin</span>
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {accounts.map((account, index) => {
            const meta = getAccountStatusMeta(account.status);
            const isNext = activeSlotIndex === index;
            const isSelected = selectedSlot === account.slot;

            return (
              <button
                key={account.slot}
                type="button"
                onClick={() => onSelectSlot(isSelected ? null : account.slot)}
                aria-pressed={isSelected}
                className={`p-3 rounded-md bg-surface-container border flex items-center justify-between gap-2 text-left transition-colors duration-state-change ${
                  isSelected || isNext
                    ? "border-primary/50"
                    : "border-outline-variant hover:border-border-strong"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-title text-[13px] font-semibold text-on-surface">
                      {account.slot} {account.countryCode}
                    </span>
                    {isNext && (
                      <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary font-mono text-[10px] font-medium">
                        Next
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-on-surface-variant truncate">
                    {account.tier ?? account.detail} ·{" "}
                    {formatLatency(account.latencyMs)}
                  </div>
                </div>

                <span
                  role="status"
                  className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-medium shrink-0 ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
