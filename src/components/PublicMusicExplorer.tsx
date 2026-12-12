"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { usePlayer } from "./PlayerContext";
import {
  IconAlertCircle,
  IconCheck,
  IconDisc,
  IconPlay,
  IconPlayNext,
  IconPlus,
  IconRadio,
  IconSearch,
  IconSpinner,
} from "./icons";
import type { PublicQualityOption, PublicTrack } from "./types";

const QUALITY_OPTIONS: Array<{
  id: PublicQualityOption;
  label: string;
  note: string;
}> = [
  { id: "max", label: "Hi-Res Lossless", note: "24-bit / 192 kHz FLAC" },
  { id: "lossless", label: "CD Lossless", note: "16-bit / 44.1 kHz FLAC" },
  { id: "high", label: "High", note: "320 kbps AAC" },
];

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return "--:--";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function getQualityLabel(quality: PublicQualityOption): string {
  switch (quality) {
    case "max":
      return "Hi-Res Lossless";
    case "lossless":
      return "CD Lossless";
    case "high":
    default:
      return "High 320 kbps";
  }
}

function TrackCover({ src, alt }: { src: string | null; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && failedSrc !== src);

  return (
    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md border border-outline-variant bg-surface-container">
      {showImage && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          width={56}
          height={56}
          onError={() => setFailedSrc(src)}
          className="h-14 w-14 object-cover"
        />
      ) : (
        <div className="flex h-14 w-14 items-center justify-center text-outline">
          <IconDisc className="h-5 w-5" />
        </div>
      )}
    </div>
  );
}

export function PublicMusicExplorer() {
  const {
    searchQuery,
    searchResults,
    hasSearched,
    searchLoading,
    searchError,
    importNotice,
    preferredQuality,
    setPreferredQuality,
    setSearchQuery,
    runPublicSearch,
    importPlaylistUrl,
    currentItem,
    isPlaying,
    isResolvingStream,
    resolvingTrackKey,
    playNow,
    playNext,
    addToQueue,
    playAll,
  } = usePlayer();

  const [actionFeedback, setActionFeedback] = useState<{
    key: string;
    type: "next" | "queue";
  } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const triggerFeedback = (key: string, type: "next" | "queue") => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setActionFeedback({ key, type });
    feedbackTimerRef.current = setTimeout(() => {
      setActionFeedback(null);
      feedbackTimerRef.current = null;
    }, 1500);
  };

  const isUrlInput = /^https?:\/\//i.test(searchQuery.trim());

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isUrlInput) {
      void importPlaylistUrl(searchQuery);
    } else {
      void runPublicSearch();
    }
  };

  const handlePlayNextClick = (track: PublicTrack) => {
    playNext(track);
    triggerFeedback(`${track.source}:${track.id}`, "next");
  };

  const handleAddToQueueClick = (track: PublicTrack) => {
    addToQueue(track);
    triggerFeedback(`${track.source}:${track.id}`, "queue");
  };

  return (
    <section
      aria-labelledby="public-explorer-heading"
      className="flex flex-col gap-5 rounded-lg border border-outline-variant bg-surface-container-low p-5 sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <h2
            id="public-explorer-heading"
            className="font-headline text-headline-lg text-on-surface"
          >
            Pencarian Tidal &amp; Pemutar Web
          </h2>
          <p className="max-w-prose font-body text-body-md text-on-surface-variant">
            Cari lagu dari katalog Tidal atau tempel link playlist publik
            (Tidal, Spotify, Apple Music, YouTube, YouTube Music) untuk langsung
            masuk ke antrean hingga Hi-Res Lossless (24-bit FLAC).
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 bg-secondary-container px-3 py-1.5 font-label text-label-sm text-on-secondary-container">
          <IconRadio className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>Katalog Tidal</span>
        </span>
      </header>

      {/* Tidal Quality Selector */}
      <div
        role="group"
        aria-label="Pilih kualitas audio Tidal"
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {QUALITY_OPTIONS.map((option) => {
          const active = preferredQuality === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => setPreferredQuality(option.id)}
              className={`flex min-h-[44px] items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-left transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? "border-primary bg-secondary-container text-on-secondary-container"
                  : "border-outline-variant bg-surface-container text-on-surface hover:bg-surface-container-high"
              }`}
            >
              <span className="truncate font-label text-label-lg">
                {option.label}
              </span>
              <span className="shrink-0 font-mono text-mono-sm opacity-85">
                {option.note}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search Form */}
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <label
            htmlFor="public-catalog-search"
            className="font-label text-label-lg text-on-surface"
          >
            Cari lagu atau artis di Tidal
          </label>
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
            <input
              id="public-catalog-search"
              type="search"
              maxLength={500}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ketik judul lagu, artis, atau tempel link playlist (Spotify, Apple Music, YouTube, Tidal)..."
              className="min-h-[44px] w-full rounded-md border border-outline-variant bg-surface-container-lowest pl-10 pr-3.5 py-2 font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={searchLoading}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
        >
          {searchLoading ? (
            <IconSpinner className="h-4 w-4 animate-spin shrink-0" />
          ) : (
            <IconSearch className="h-4 w-4 shrink-0" />
          )}
          <span>
            {searchLoading
              ? isUrlInput
                ? "Mengimpor..."
                : "Mencari..."
              : isUrlInput
                ? "Import Playlist"
                : "Cari Lagu"}
          </span>
        </button>
      </form>

      {/* Import Success Notice */}
      {importNotice && !searchError && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-success bg-success-container px-4 py-3 text-body-sm text-on-success-container"
        >
          <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{importNotice}</span>
        </div>
      )}

      {/* Error State */}
      {searchError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-error bg-error-container px-4 py-3 text-body-sm text-on-error-container"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex flex-col gap-1">
            <span className="font-medium">{searchError}</span>
            <span>
              Coba kata kunci lain atau tunggu sebentar lalu ulangi pencarian.
            </span>
          </div>
        </div>
      )}

      {/* Loading State */}
      {searchLoading && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-md border border-outline-variant bg-surface-container-lowest px-4 py-6 text-body-md text-on-surface-variant"
        >
          <IconSpinner className="h-5 w-5 animate-spin text-primary shrink-0" />
          <span>Mengambil hasil katalog dari Tidal...</span>
        </div>
      )}

      {/* Initial Empty State */}
      {!searchLoading && !hasSearched && !searchError && (
        <div className="rounded-md border border-outline-variant bg-surface-container-lowest px-4 py-6 text-body-sm text-on-surface-variant">
          Pilih kualitas audio di atas, masukkan judul lagu atau nama artis pada
          kolom pencarian, lalu tekan{" "}
          <strong className="font-semibold text-on-surface">Cari Lagu</strong>{" "}
          untuk mulai memutar atau menyusun antrean dari Tidal.
        </div>
      )}

      {/* No Results State */}
      {!searchLoading &&
        hasSearched &&
        !searchError &&
        searchResults.length === 0 && (
          <div className="rounded-md border border-outline-variant bg-surface-container-lowest px-4 py-6 text-body-sm text-on-surface-variant">
            Tidak ditemukan lagu yang cocok di{" "}
            <strong className="font-semibold text-on-surface">Tidal</strong>{" "}
            untuk kata kunci tersebut. Coba ejaan atau judul lain.
          </div>
        )}

      {/* Results Header & Track List */}
      {!searchLoading && searchResults.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-outline-variant bg-surface-container px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2 font-body text-body-sm text-on-surface-variant">
              <span className="font-mono text-mono-md font-semibold text-on-surface tabular-nums">
                {searchResults.length} hasil
              </span>
              <span aria-hidden="true">/</span>
              <span className="rounded-sm border border-primary/25 bg-secondary-container px-2 py-0.5 font-label text-label-sm text-on-secondary-container">
                Tidal
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-mono text-mono-sm text-on-surface">
                {getQualityLabel(preferredQuality)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => playAll(searchResults)}
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <IconPlay className="h-4 w-4 shrink-0" />
              <span>Putar Semua</span>
            </button>
          </div>

          <ul className="flex flex-col gap-2">
            {searchResults.map((track) => {
              const trackKey = `${track.source}:${track.id}`;
              const isCurrent =
                currentItem?.track.source === track.source &&
                currentItem?.track.id === track.id;
              const isResolvingThis =
                isResolvingStream && resolvingTrackKey === trackKey;
              const nextConfirmed =
                actionFeedback?.key === trackKey &&
                actionFeedback.type === "next";
              const queueConfirmed =
                actionFeedback?.key === trackKey &&
                actionFeedback.type === "queue";

              return (
                <li
                  key={trackKey}
                  className={`flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between ${
                    isCurrent
                      ? "border-primary bg-surface-container"
                      : "border-outline-variant bg-surface-container-lowest"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <TrackCover
                      src={track.coverUrl}
                      alt={`Sampul ${track.album || track.title}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate font-title text-title-md text-on-surface">
                          {track.title}
                        </h3>
                        {isCurrent && (
                          <span className="rounded-sm bg-primary px-1.5 py-0.5 font-label text-label-sm text-on-primary">
                            {isPlaying ? "Diputar" : "Aktif"}
                          </span>
                        )}
                      </div>
                      <p className="truncate font-body text-body-sm text-on-surface-variant">
                        {track.artist}
                        {track.album ? ` / ${track.album}` : ""}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-sm border border-primary/25 bg-secondary-container px-1.5 py-0.5 font-label text-label-sm text-on-secondary-container">
                          Tidal
                        </span>
                        <span className="rounded-sm border border-outline-variant bg-surface-container px-1.5 py-0.5 font-mono text-mono-sm text-on-surface-variant">
                          {track.qualityLabel}
                        </span>
                        <span className="font-mono text-mono-sm text-outline tabular-nums">
                          {formatDuration(track.duration)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <button
                      type="button"
                      onClick={() => playNow(track)}
                      disabled={isResolvingThis}
                      className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-md bg-primary px-3.5 py-2 font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                    >
                      {isResolvingThis ? (
                        <IconSpinner className="h-4 w-4 animate-spin shrink-0" />
                      ) : (
                        <IconPlay className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {isResolvingThis ? "Memuat..." : "Putar Sekarang"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePlayNextClick(track)}
                      className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-md border border-outline-variant bg-surface-container px-3 py-2 font-label text-label-lg text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {nextConfirmed ? (
                        <IconCheck className="h-4 w-4 text-success shrink-0" />
                      ) : (
                        <IconPlayNext className="h-4 w-4 text-primary shrink-0" />
                      )}
                      <span>
                        {nextConfirmed ? "Berikutnya" : "Putar Berikutnya"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddToQueueClick(track)}
                      className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-md border border-outline-variant bg-surface-container px-3 py-2 font-label text-label-lg text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {queueConfirmed ? (
                        <IconCheck className="h-4 w-4 text-success shrink-0" />
                      ) : (
                        <IconPlus className="h-4 w-4 text-primary shrink-0" />
                      )}
                      <span>
                        {queueConfirmed ? "Masuk Antrean" : "+ Antrean"}
                      </span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
