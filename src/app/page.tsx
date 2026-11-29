"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { AudioPlayerBar, type ActivePlayback } from "@/components/AudioPlayerBar";
import { CatalogBrowser } from "@/components/CatalogBrowser";
import { IconShield } from "@/components/icons";
import { ManifestStatusPanel } from "@/components/ManifestStatusPanel";
import type { AddonStream, NormalizedTrack } from "@/components/types";

export default function HomePage() {
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);

  const handleFallbackToLossless = useCallback(
    async (track: NormalizedTrack, reason: string) => {
      try {
        const res = await fetch(
          `/stream/${encodeURIComponent(track.id)}?quality=LOSSLESS&atmos=off`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const stream = (await res.json()) as AddonStream;
        if (!stream.url) return;

        setPlayback({
          track,
          stream,
          fallbackNotice: `${reason} Playing 16-bit / 44.1 kHz Lossless CDN fallback.`,
        });
      } catch {
        // Keep current playback state if fallback fails.
      }
    },
    []
  );

  return (
    <div className="min-h-screen bg-[var(--bg-page)] pb-28">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">
              bassnyamendutmendut
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Zero-proxy Tidal BitChord addon and direct CDN audio inspector
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/manifest.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
            >
              /manifest.json
            </a>
            <Link
              href="/admin"
              aria-label="Open admin panel"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <IconShield className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <ManifestStatusPanel />
        <CatalogBrowser
          activeTrackId={playback?.track.id ?? null}
          onPlayStream={setPlayback}
        />
      </main>

      <AudioPlayerBar
        playback={playback}
        onFallbackToLossless={(track, reason) => {
          void handleFallbackToLossless(track, reason);
        }}
        onClose={() => setPlayback(null)}
      />
    </div>
  );
}
