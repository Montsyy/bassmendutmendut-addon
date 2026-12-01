"use client";

import Image from "next/image";
import { useCallback, useState, type FormEvent } from "react";
import type { ActivePlayback } from "./AudioPlayerBar";
import { downloadTrackDirect, type DownloadProgress } from "./flac-tags";
import {
  IconAlertCircle,
  IconCheck,
  IconChevronDown,
  IconDisc,
  IconDownload,
  IconPlay,
  IconSearch,
} from "./icons";
import type {
  AddonStream,
  ApiErrorPayload,
  NormalizedAlbum,
  NormalizedTrack,
  UiQualityTier,
} from "./types";

type SearchType = "tracks" | "albums";

interface CatalogBrowserProps {
  adminPassword: string;
  streamBaseUrl: string | null;
  activeTrackId: string | null;
  onPlayStream: (playback: ActivePlayback) => void;
}

interface TrackDownloadState {
  status: "downloading" | "done" | "error";
  label: string;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return "--:--";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatQualityBadge(track: NormalizedTrack): string {
  const { codec, bitDepth, sampleRate, label } = track.audioQuality;
  const parts: string[] = [];
  if (codec) parts.push(codec.toUpperCase());
  if (bitDepth) parts.push(`${bitDepth}-bit`);
  if (sampleRate) {
    const khz = Number((sampleRate / 1000).toFixed(1));
    parts.push(`${khz} kHz`);
  }
  return parts.length > 0 ? parts.join(" / ") : label;
}

function isTrackFlacEligible(track: NormalizedTrack): boolean {
  if (typeof track.isFlac === "boolean") {
    return track.isFlac;
  }
  const tags = (track.mediaMetadata?.tags ?? []).map((tag) =>
    tag.toUpperCase()
  );
  const hasFlacTag =
    tags.includes("LOSSLESS") ||
    tags.includes("HIRES_LOSSLESS") ||
    tags.includes("HI_RES_LOSSLESS");
  const tier = (track.audioQuality?.tier ?? "").toUpperCase();
  const hasFlacTier = tier === "LOSSLESS" || tier === "HI_RES_LOSSLESS";
  return hasFlacTag || hasFlacTier;
}

export function CatalogBrowser({
  adminPassword,
  streamBaseUrl,
  activeTrackId,
  onPlayStream,
}: CatalogBrowserProps) {
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState<SearchType>("tracks");
  const [quality, setQuality] = useState<UiQualityTier>("LOSSLESS");
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<NormalizedTrack[]>([]);
  const [albums, setAlbums] = useState<NormalizedAlbum[]>([]);
  const [expandedAlbums, setExpandedAlbums] = useState<
    Record<string, { loading: boolean; error?: string; tracks?: NormalizedTrack[] }>
  >({});
  const [loadingPlayId, setLoadingPlayId] = useState<string | null>(null);
  const [downloadStates, setDownloadStates] = useState<
    Record<string, TrackDownloadState>
  >({});
  const [actionError, setActionError] = useState<string | null>(null);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Enter a track, artist, or album query to search.");
      return;
    }

    setLoading(true);
    setError(null);
    setActionError(null);
    setHasSearched(true);

    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}&type=${encodeURIComponent(searchType)}&quality=${encodeURIComponent(quality)}&limit=20`,
        {
          cache: "no-store",
          headers: {
            "x-admin-password": adminPassword,
          },
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        tracks?: NormalizedTrack[];
        albums?: NormalizedAlbum[];
      } & ApiErrorPayload;

      if (!res.ok) {
        throw new Error(data.message || `Search failed (${res.status})`);
      }

      setTracks(Array.isArray(data.tracks) ? data.tracks : []);
      setAlbums(Array.isArray(data.albums) ? data.albums : []);
      setExpandedAlbums({});
    } catch (err) {
      setTracks([]);
      setAlbums([]);
      setError(
        err instanceof Error ? err.message : "Failed to search Tidal catalog"
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePlayTrack = useCallback(
    async (track: NormalizedTrack) => {
      if (!isTrackFlacEligible(track)) return;
      if (!streamBaseUrl) {
        setActionError(
          "Private stream endpoint is still loading. Refresh the admin manifest card above."
        );
        return;
      }

      setLoadingPlayId(track.id);
      setActionError(null);
      try {
        const res = await fetch(
          `${streamBaseUrl}/${encodeURIComponent(track.id)}?quality=${encodeURIComponent(quality)}&atmos=off`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as AddonStream &
          ApiErrorPayload;

        if (!res.ok || !data.url) {
          throw new Error(data.message || `Stream unavailable (${res.status})`);
        }

        onPlayStream({
          track,
          stream: data,
          fallbackNotice: null,
        });
      } catch (err) {
        setActionError(
          err instanceof Error
            ? err.message
            : `Unable to resolve stream for "${track.title}"`
        );
      } finally {
        setLoadingPlayId(null);
      }
    },
    [quality, streamBaseUrl, onPlayStream]
  );

  const handleDownloadTrack = useCallback(
    async (track: NormalizedTrack) => {
      if (!isTrackFlacEligible(track)) return;
      setActionError(null);
      setDownloadStates((prev) => ({
        ...prev,
        [track.id]: { status: "downloading", label: "Resolving" },
      }));

      try {
        const result = await downloadTrackDirect(
          track,
          quality,
          adminPassword,
          (progress: DownloadProgress) => {
            let label = "Downloading";
            if (progress.phase === "resolving") label = "Resolving";
            else if (progress.phase === "downloading") {
              label =
                progress.percent !== null ? `${progress.percent}%` : "Fetching";
            } else if (progress.phase === "tagging") {
              label = "Tagging";
            } else if (progress.phase === "saving") {
              label = "Saving";
            }
            setDownloadStates((prev) => ({
              ...prev,
              [track.id]: { status: "downloading", label },
            }));
          }
        );

        const doneLabel = result.usedFallbackQuality
          ? "Saved (Lossless)"
          : result.tagged
            ? "Saved + Tagged"
            : "Saved";

        setDownloadStates((prev) => ({
          ...prev,
          [track.id]: { status: "done", label: doneLabel },
        }));

        setTimeout(() => {
          setDownloadStates((prev) => {
            const next = { ...prev };
            if (next[track.id]?.status === "done") {
              delete next[track.id];
            }
            return next;
          });
        }, 4000);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Download failed";
        setDownloadStates((prev) => ({
          ...prev,
          [track.id]: { status: "error", label: "Failed" },
        }));
        setActionError(message);
      }
    },
    [quality, adminPassword]
  );

  const toggleAlbumTracks = async (albumId: string) => {
    const existing = expandedAlbums[albumId];
    if (existing?.tracks) {
      setExpandedAlbums((prev) => {
        const next = { ...prev };
        delete next[albumId];
        return next;
      });
      return;
    }

    setExpandedAlbums((prev) => ({
      ...prev,
      [albumId]: { loading: true },
    }));

    try {
      const res = await fetch(`/api/album/${encodeURIComponent(albumId)}`, {
        cache: "no-store",
        headers: {
          "x-admin-password": adminPassword,
        },
      });
      const data = (await res.json().catch(() => ({}))) as {
        album?: NormalizedAlbum;
      } & ApiErrorPayload;

      if (!res.ok || !data.album) {
        throw new Error(data.message || `Failed to load album (${res.status})`);
      }

      setExpandedAlbums((prev) => ({
        ...prev,
        [albumId]: {
          loading: false,
          tracks: Array.isArray(data.album?.tracks) ? data.album.tracks : [],
        },
      }));
    } catch (err) {
      setExpandedAlbums((prev) => ({
        ...prev,
        [albumId]: {
          loading: false,
          error:
            err instanceof Error ? err.message : "Could not load album tracks",
        },
      }));
    }
  };

  const renderTrackRow = (track: NormalizedTrack) => {
    const coverUrl =
      track.coverArt?.sm || track.coverArt?.md || track.artworkURL;
    const isPlayingThis = activeTrackId === track.id;
    const isResolvingPlay = loadingPlayId === track.id;
    const dlState = downloadStates[track.id];
    const flacEligible = isTrackFlacEligible(track);
    const artistLabel =
      track.artists.length > 0 ? track.artists.join(", ") : track.artist;

    return (
      <li
        key={track.id}
        className={`flex flex-col gap-4 rounded-xl border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
          isPlayingThis
            ? "border-[var(--accent-solid)] bg-[var(--bg-subtle)]"
            : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
        }`}
      >
        <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {coverUrl ? (
              <Image
                src={coverUrl}
                alt={`${track.album || track.title} cover art`}
                width={64}
                height={64}
                unoptimized
                className="h-16 w-16 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center text-[var(--text-muted)]">
                <IconDisc className="h-6 w-6" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {track.title}
              </h3>
              {track.explicit && (
                <span
                  aria-label="Explicit"
                  title="Explicit"
                  className="inline-flex h-4 items-center rounded border border-[var(--border-strong)] px-1 font-mono text-[10px] font-semibold text-[var(--text-secondary)]"
                >
                  E
                </span>
              )}
            </div>

            <p className="mt-0.5 truncate text-sm text-[var(--text-secondary)]">
              {artistLabel}
            </p>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
              <span className="truncate max-w-[220px]">{track.album}</span>
              {track.year && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-mono tabular-nums">{track.year}</span>
                </>
              )}
              <span aria-hidden="true">/</span>
              <span className="font-mono tabular-nums">
                {formatDuration(track.duration)}
              </span>
              {track.isrc && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-mono uppercase">{track.isrc}</span>
                </>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)]">
                {formatQualityBadge(track)}
              </span>
              {track.audioModes.includes("DOLBY_ATMOS") && (
                <span className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  Dolby Atmos
                </span>
              )}
              {!flacEligible && (
                <span className="inline-flex items-center rounded-md border border-zinc-700/80 bg-zinc-800/70 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-400">
                  Non-FLAC (Skipped)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <button
            type="button"
            onClick={() => void handlePlayTrack(track)}
            disabled={!flacEligible || isResolvingPlay}
            title={
              !flacEligible
                ? "Non-FLAC track is skipped in Strict FLAC Only mode"
                : undefined
            }
            aria-label={`Play ${track.title}`}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--accent-solid)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-initial"
          >
            <IconPlay className="h-4 w-4" />
            <span>
              {isResolvingPlay
                ? "Resolving"
                : isPlayingThis
                  ? "Playing"
                  : "Play"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadTrack(track)}
            disabled={!flacEligible || dlState?.status === "downloading"}
            title={
              !flacEligible
                ? "Non-FLAC track is skipped in Strict FLAC Only mode"
                : undefined
            }
            aria-label={`Download ${track.title}`}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-initial"
          >
            {dlState?.status === "done" ? (
              <IconCheck className="h-4 w-4 text-emerald-400" />
            ) : (
              <IconDownload className="h-4 w-4" />
            )}
            <span>{dlState ? dlState.label : "Download"}</span>
          </button>
        </div>
      </li>
    );
  };

  return (
    <section
      aria-labelledby="catalog-panel-heading"
      className="noir-panel rounded-2xl border border-[var(--border-hairline)] p-5 sm:p-6"
    >
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <h2
          id="catalog-panel-heading"
          className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
        >
          Catalog Search, Direct Stream and Download
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Streams and downloads resolve directly from Tidal CDN URLs in your
          browser without proxying audio bytes through the server.
        </p>
      </div>

      <form onSubmit={handleSearch} className="mt-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Search type"
            className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
          >
            <button
              type="button"
              onClick={() => setSearchType("tracks")}
              aria-pressed={searchType === "tracks"}
              className={`min-h-[36px] rounded-md px-3.5 text-sm font-medium transition-colors ${
                searchType === "tracks"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Tracks
            </button>
            <button
              type="button"
              onClick={() => setSearchType("albums")}
              aria-pressed={searchType === "albums"}
              className={`min-h-[36px] rounded-md px-3.5 text-sm font-medium transition-colors ${
                searchType === "albums"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Albums
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="catalog-search-input" className="sr-only">
              Search tracks or albums
            </label>
            <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="catalog-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                searchType === "tracks"
                  ? "Search tracks, artists, or ISRC..."
                  : "Search albums or artists..."
              }
              className="min-h-[44px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-3.5 pl-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="sm:w-52">
            <label htmlFor="quality-select" className="sr-only">
              Audio quality tier
            </label>
            <select
              id="quality-select"
              value={quality}
              onChange={(e) => setQuality(e.target.value as UiQualityTier)}
              className="min-h-[44px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--text-primary)]"
            >
              <option value="HI_RES_LOSSLESS">
                HI_RES_LOSSLESS (24-bit FLAC)
              </option>
              <option value="LOSSLESS">LOSSLESS (16-bit FLAC)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[var(--accent-solid)] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <IconSearch className="h-4 w-4" />
            <span>{loading ? "Searching" : "Search"}</span>
          </button>
        </div>
      </form>

      {(error || actionError) && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-3 text-sm text-[var(--status-err-text)]"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error || actionError}</span>
        </div>
      )}

      {loading && (
        <div
          aria-live="polite"
          className="mt-6 space-y-3"
        >
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="flex items-center gap-4 rounded-xl border border-[var(--border-hairline)] p-4"
            >
              <div className="h-16 w-16 shrink-0 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/5 animate-pulse rounded bg-[var(--bg-subtle)]" />
                <div className="h-3.5 w-1/3 animate-pulse rounded bg-[var(--bg-subtle)]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-[var(--bg-subtle)]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && !hasSearched && (
        <div className="mt-6 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 py-10 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Search the Tidal catalog
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Inspect normalized metadata, play FLAC audio directly from CDN, or
            save tagged FLAC files in your browser.
          </p>
        </div>
      )}

      {!loading &&
        hasSearched &&
        !error &&
        tracks.length === 0 &&
        albums.length === 0 && (
          <div className="mt-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-8 text-center text-sm text-[var(--text-secondary)]">
            No matching {searchType} found for &ldquo;{query}&rdquo;.
          </div>
        )}

      {!loading && tracks.length > 0 && (
        <ul aria-label="Track search results" className="mt-6 space-y-3">
          {tracks.map(renderTrackRow)}
        </ul>
      )}

      {!loading && albums.length > 0 && (
        <ul aria-label="Album search results" className="mt-6 space-y-4">
          {albums.map((album) => {
            const coverUrl = album.coverArt?.md || album.coverArt?.sm;
            const expanded = expandedAlbums[album.id];
            const isOpen = Boolean(expanded?.tracks || expanded?.loading || expanded?.error);

            return (
              <li
                key={album.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-4 sm:items-center">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                      {coverUrl ? (
                        <Image
                          src={coverUrl}
                          alt={`${album.title} cover art`}
                          width={80}
                          height={80}
                          unoptimized
                          className="h-20 w-20 object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-20 items-center justify-center text-[var(--text-muted)]">
                          <IconDisc className="h-7 w-7" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {album.title}
                      </h3>
                      <p className="mt-0.5 truncate text-sm text-[var(--text-secondary)]">
                        {album.albumArtist}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-[var(--text-muted)]">
                        {album.year && <span>{album.year}</span>}
                        {album.numberOfTracks !== null && (
                          <>
                            <span aria-hidden="true">/</span>
                            <span>{album.numberOfTracks} tracks</span>
                          </>
                        )}
                        <span aria-hidden="true">/</span>
                        <span>{album.audioQuality}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void toggleAlbumTracks(album.id)}
                    aria-expanded={isOpen}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
                  >
                    <span>
                      {expanded?.loading
                        ? "Loading tracks"
                        : expanded?.tracks
                          ? "Hide tracks"
                          : "View tracks"}
                    </span>
                    <IconChevronDown
                      className={`h-4 w-4 transition-transform ${
                        expanded?.tracks ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>

                {expanded?.error && (
                  <div
                    role="alert"
                    className="mt-3 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs text-[var(--status-err-text)]"
                  >
                    {expanded.error}
                  </div>
                )}

                {expanded?.tracks && expanded.tracks.length > 0 && (
                  <ul
                    aria-label={`Tracks in ${album.title}`}
                    className="mt-4 space-y-2.5 border-t border-[var(--border-hairline)] pt-4"
                  >
                    {expanded.tracks.map(renderTrackRow)}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
