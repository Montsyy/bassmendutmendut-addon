"use client";

import { useState } from "react";
import { APP_VERSION } from "@/lib/version";
import {
  IconAlertCircle,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconLink,
  IconLock,
  IconRefresh,
} from "./icons";
import type { AdminManifestResponse } from "./types";

interface ManifestStatusPanelProps {
  manifest: AdminManifestResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type CopyTarget = "base" | "manifest" | null;

export function ManifestStatusPanel({
  manifest,
  loading,
  error,
  onRefresh,
}: ManifestStatusPanelProps) {
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget>(null);

  const handleCopy = async (target: "base" | "manifest", value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? null : prev));
      }, 2000);
    } catch {
      const inputId =
        target === "base" ? "admin-base-url-field" : "admin-manifest-url-field";
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.select();
      }
    }
  };

  const baseUrl = manifest?.baseUrl ?? "";
  const manifestUrl = manifest?.manifestUrl ?? "";
  const versionLabel = manifest?.version ? `v${manifest.version}` : `v${APP_VERSION}`;

  return (
    <section
      aria-labelledby="admin-manifest-heading"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <IconLink className="h-4 w-4 text-emerald-400" />
            <h2
              id="admin-manifest-heading"
              className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              Private BitChord Manifest
            </h2>
            <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              {versionLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--status-ok-text)]">
              <IconLock className="h-3 w-3" />
              <span>Admin-Only</span>
            </span>
            {manifest && (
              <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                {manifest.keySource === "env"
                  ? "ADMIN_MANIFEST_KEY"
                  : "Derived Key"}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Use this private tokenized URL in BitChord via Settings &gt; Sources
            &gt; Add Source. Unauthenticated root manifest and stream routes
            return 403 Forbidden.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh admin manifest URL"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--accent-solid)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <IconRefresh
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          <span>{loading ? "Loading..." : "Refresh URL"}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-3 text-xs text-[var(--status-err-text)]"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {/* Private Manifest URL */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
          <label
            htmlFor="admin-manifest-url-field"
            className="block text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
          >
            Admin Manifest URL
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="admin-manifest-url-field"
              type="text"
              readOnly
              value={
                manifestUrl ||
                (loading ? "Loading private manifest URL..." : "Unavailable")
              }
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Admin Manifest URL"
              className="min-h-[40px] w-full min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
            />
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy("manifest", manifestUrl)}
                disabled={!manifestUrl}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {copiedTarget === "manifest" ? (
                  <>
                    <IconCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <IconCopy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              {manifestUrl && (
                <a
                  href={manifestUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open private manifest JSON"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-page)]"
                >
                  <span>JSON</span>
                  <IconExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Private Base URL */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
          <label
            htmlFor="admin-base-url-field"
            className="block text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
          >
            Admin Base URL
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="admin-base-url-field"
              type="text"
              readOnly
              value={
                baseUrl ||
                (loading ? "Loading private base URL..." : "Unavailable")
              }
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Admin Base URL"
              className="min-h-[40px] w-full min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopy("base", baseUrl)}
              disabled={!baseUrl}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {copiedTarget === "base" ? (
                <>
                  <IconCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <IconCopy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <span aria-live="polite" className="sr-only">
        {copiedTarget === "base"
          ? "Admin Base URL copied to clipboard."
          : copiedTarget === "manifest"
            ? "Admin Manifest URL copied to clipboard."
            : ""}
      </span>
    </section>
  );
}
