"use client";

import Image from "next/image";
import { useCallback, useState, type FormEvent } from "react";
import type { ActivePlayback } from "./AudioPlayerBar";
import { downloadTrackDirect, type DownloadProgress } from "./flac-tags";
import { encodeUnifiedTrackId } from "@/lib/unified-bitchord";
import {
  IconAlertCircle,
  IconArchive,
  IconCheck,
  IconChevronDown,
  IconDisc,
  IconDownload,
  IconMusic,
  IconPlay,
  IconRadio,
  IconSearch,
} from "./icons";
import type {
  AddonStream,
  ApiErrorPayload,
  CatalogSource,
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

const SOURCE_OPTIONS: Array<{
  id: CatalogSource;
  label: string;
  shortNote: string;
}> = [
  { id: "tidal", label: "Tidal", shortNote: "Hi-Res / Lossless" },
  { id: "netease", label: "NetEase Non-VIP", shortNote: "Strict Non-VIP" },
  { id: "archive", label: "Internet Archive", shortNote: "Public Audio" },
];

function renderSourceIcon(source: CatalogSource) {
  switch (source) {
    case "netease":
      return <IconMusic className="h-4 w-4 text-tertiary shrink-0" />;
    case "archive":
      return <IconArchive className="h-4 w-4 text-success shrink-0" />;
    case "tidal":
    default:
      return <IconRadio className="h-4 w-4 text-primary shrink-0" />;
  }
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

export function CatalogBrowser({
  adminPassword,
  streamBaseUrl,
  activeTrackId,
  onPlayStream,
}: CatalogBrowserProps) {
  const [source, setSource] = useState<CatalogSource>("tidal");
  const [resultsSource, setResultsSource] = useState<CatalogSource>("tidal");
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

  const handleSourceChange = (nextSource: CatalogSource) => {
    if (nextSource === source) return;
    setSource(nextSource);
    if (nextSource !== "tidal") {
      setSearchType("tracks");
    }
    setTracks([]);
    setAlbums([]);
    setExpandedAlbums({});
    setHasSearched(false);
    setError(null);
    setActionError(null);
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Enter a track, artist, or album query to search.");
      return;
    }

    const effectiveType: SearchType = source === "tidal" ? searchType : "tracks";

    setLoading(true);
    setError(null);
    setActionError(null);
    setHasSearched(true);

    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}&source=${encodeURIComponent(source)}&type=${encodeURIComponent(effectiveType)}&quality=${encodeURIComponent(quality)}&limit=20`,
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
        source?: CatalogSource;
      } & ApiErrorPayload;

      if (!res.ok) {
        throw new Error(data.message || `Search failed (${res.status})`);
      }

      setResultsSource(data.source ?? source);
      setTracks(Array.isArray(data.tracks) ? data.tracks : []);
      setAlbums(
        source === "tidal" && Array.isArray(data.albums) ? data.albums : []
      );
      setExpandedAlbums({});
    } catch (err) {
      setTracks([]);
      setAlbums([]);
      setError(
        err instanceof Error ? err.message : "Failed to search catalog"
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePlayTrack = useCallback(
    async (track: NormalizedTrack) => {
      if (!streamBaseUrl) {
        setActionError(
          "Private stream endpoint is still loading. Refresh the admin manifest card above."
        );
        return;
      }

      setLoadingPlayId(track.id);
      setActionError(null);
      try {
        const unifiedId = encodeUnifiedTrackId(resultsSource, track.id);
        const streamQuery =
          resultsSource === "tidal"
            ? `?quality=${encodeURIComponent(quality)}&atmos=off`
            : "";
        const res = await fetch(
          `${streamBaseUrl}/${encodeURIComponent(unifiedId)}${streamQuery}`,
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
          source: resultsSource,
          fallbackStage: "none",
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
    [onPlayStream, quality, resultsSource, streamBaseUrl]
  );

  const handleDownloadTrack = useCallback(
    async (track: NormalizedTrack) => {
      if (resultsSource !== "tidal") return;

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
    [quality, adminPassword, resultsSource]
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
    const artistLabel =
      track.artists.length > 0 ? track.artists.join(", ") : track.artist;

    return (
      <li
        key={track.id}
        className={`flex flex-col gap-4 rounded-md border p-4 transition-colors duration-state-change ease-state-change sm:flex-row sm:items-center sm:justify-between ${
          isPlayingThis
            ? "border-primary bg-surface-container-high"
            : "border-outline-variant bg-surface-container"
        }`}
      >
        <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest">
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
              <div className="flex h-16 w-16 items-center justify-center text-outline">
                <IconDisc className="h-6 w-6" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-title text-title-md text-on-surface">
                {track.title}
              </h3>
              {track.explicit && (
                <span
                  aria-label="Explicit"
                  title="Explicit"
                  className="inline-flex h-4 items-center rounded-sm border border-outline px-1 font-mono text-[10px] font-semibold text-on-surface-variant"
                >
                  E
                </span>
              )}
            </div>

            <p className="mt-0.5 truncate font-body text-body-sm text-on-surface-variant">
              {artistLabel}
            </p>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-mono-sm text-outline">
              <span className="max-w-[220px] truncate">{track.album}</span>
              {track.year && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="tabular-nums">{track.year}</span>
                </>
              )}
              <span aria-hidden="true">/</span>
              <span className="tabular-nums">
                {formatDuration(track.duration)}
              </span>
              {track.isrc && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="uppercase">{track.isrc}</span>
                </>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-sm border border-outline-variant bg-surface-container-lowest px-2 py-0.5 font-mono text-mono-sm text-on-surface">
                {formatQualityBadge(track)}
              </span>
              {track.audioModes.includes("DOLBY_ATMOS") && (
                <span className="inline-flex items-center rounded-sm border border-outline-variant bg-surface-container-lowest px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant">
                  Dolby Atmos
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <button
            type="button"
            onClick={() => void handlePlayTrack(track)}
            disabled={isResolvingPlay}
            aria-label={`Play ${track.title}`}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-primary text-on-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary px-4 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60 sm:flex-initial"
          >
            <IconPlay className="h-4 w-4 shrink-0" />
            <span>
              {isResolvingPlay
                ? "Resolving"
                : isPlayingThis
                  ? "Playing"
                  : "Play"}
            </span>
          </button>

          {resultsSource === "tidal" && (
            <button
              type="button"
              onClick={() => void handleDownloadTrack(track)}
              disabled={dlState?.status === "downloading"}
              aria-label={`Download ${track.title}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-surface-container-low border border-outline-variant px-4 py-2 font-label text-label-lg text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60 sm:flex-initial"
            >
              {dlState?.status === "done" ? (
                <IconCheck className="h-4 w-4 text-success shrink-0" />
              ) : (
                <IconDownload className="h-4 w-4 text-primary shrink-0" />
              )}
              <span>{dlState ? dlState.label : "Download"}</span>
            </button>
          )}
        </div>
      </li>
    );
  };

  const activeSourceMeta =
    SOURCE_OPTIONS.find((item) => item.id === source) ?? SOURCE_OPTIONS[0];

  return (
    <section
      aria-labelledby="catalog-panel-heading"
      className="flex flex-col gap-6 rounded-lg bg-surface-container-low border border-outline-variant p-5 sm:p-6"
    >
      <header className="flex flex-col gap-1 border-b border-outline-variant pb-4">
        <h2
          id="catalog-panel-heading"
          className="font-headline text-headline-md text-on-surface"
        >
          Multi-Lane Search, Direct Stream &amp; Download
        </h2>
        <p className="font-body text-body-sm text-on-surface-variant">
          Test search and direct CDN playback across Tidal, NetEase Non-VIP, and
          Internet Archive without proxying audio bytes through the server.
        </p>
      </header>

      <form onSubmit={handleSearch} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Source Lane Selector */}
          <div
            role="group"
            aria-label="Catalog source"
            className="inline-flex flex-wrap items-center gap-1 rounded-md border border-outline-variant bg-surface-container-lowest p-1"
          >
            {SOURCE_OPTIONS.map((option) => {
              const selected = source === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSourceChange(option.id)}
                  aria-pressed={selected}
                  className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-sm px-3 py-1.5 font-label text-label-lg transition-colors duration-state-change ease-state-change ${
                    selected
                      ? "bg-surface-container-high text-on-surface border border-outline-variant"
                      : "border border-transparent text-outline hover:text-on-surface"
                  }`}
                >
                  {renderSourceIcon(option.id)}
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search Type Selector (Tidal supports Tracks & Albums; NetEase/Archive are Tracks only) */}
          {source === "tidal" ? (
            <div
              role="group"
              aria-label="Search type"
              className="inline-flex items-center gap-1 rounded-md border border-outline-variant bg-surface-container-lowest p-1"
            >
              <button
                type="button"
                onClick={() => setSearchType("tracks")}
                aria-pressed={searchType === "tracks"}
                className={`min-h-[44px] sm:min-h-[36px] rounded-sm px-3.5 py-1.5 font-label text-label-lg transition-colors duration-state-change ease-state-change ${
                  searchType === "tracks"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-outline hover:text-on-surface"
                }`}
              >
                Tracks
              </button>
              <button
                type="button"
                onClick={() => setSearchType("albums")}
                aria-pressed={searchType === "albums"}
                className={`min-h-[44px] sm:min-h-[36px] rounded-sm px-3.5 py-1.5 font-label text-label-lg transition-colors duration-state-change ease-state-change ${
                  searchType === "albums"
                    ? "bg-surface-container-high text-on-surface"
                    : "text-outline hover:text-on-surface"
                }`}
              >
                Albums
              </button>
            </div>
          ) : (
            <span className="rounded-md border border-outline-variant bg-surface-container-lowest px-3 py-1.5 font-mono text-mono-sm text-outline">
              Tracks · {activeSourceMeta.shortNote}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative min-w-0 flex-1 flex items-center">
            <label htmlFor="catalog-search-input" className="sr-only">
              Search tracks or albums
            </label>
            <IconSearch className="pointer-events-none absolute left-3.5 h-4 w-4 text-outline" />
            <input
              id="catalog-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                source === "netease"
                  ? "Search NetEase Non-VIP tracks or artists..."
                  : source === "archive"
                    ? "Search Internet Archive audio by title or creator..."
                    : searchType === "tracks"
                      ? "Search Tidal tracks, artists, or ISRC..."
                      : "Search Tidal albums or artists..."
              }
              className="min-h-[44px] w-full rounded-md border border-outline-variant bg-surface-container-lowest pr-3.5 pl-10 font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
            />
          </div>

          {source === "tidal" ? (
            <div className="sm:w-56">
              <label htmlFor="quality-select" className="sr-only">
                Audio quality tier
              </label>
              <select
                id="quality-select"
                value={quality}
                onChange={(e) => setQuality(e.target.value as UiQualityTier)}
                className="min-h-[44px] w-full rounded-md border border-outline-variant bg-surface-container-lowest px-3.5 font-label text-label-lg text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-state-change ease-state-change"
              >
                <option value="HIGH">HIGH (320 kbps AAC)</option>
                <option value="LOSSLESS">LOSSLESS (16-bit FLAC)</option>
                <option value="HI_RES_LOSSLESS">
                  HI_RES_LOSSLESS (24-bit FLAC)
                </option>
              </select>
            </div>
          ) : (
            <div className="flex min-h-[44px] items-center rounded-md border border-outline-variant bg-surface-container-lowest px-3.5 font-mono text-mono-sm text-on-surface-variant sm:w-56">
              {source === "netease"
                ? "Auto: Lossless -> MP3"
                : "Auto: 24b FLAC -> MP3/Ogg"}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary text-on-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary px-5 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-60"
          >
            <IconSearch className="h-4 w-4 shrink-0" />
            <span>{loading ? "Searching" : "Search"}</span>
          </button>
        </div>
      </form>

      {(error || actionError) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-error bg-error-container px-4 py-3 text-body-sm text-on-error-container"
        >
          <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error || actionError}</span>
        </div>
      )}

      {loading && (
        <div aria-live="polite" className="flex flex-col gap-3">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="flex items-center gap-4 rounded-md border border-outline-variant bg-surface-container p-4"
            >
              <div className="h-16 w-16 shrink-0 animate-pulse rounded-md bg-surface-container-high" />
              <div className="flex-1 flex flex-col gap-2">
                <div className="h-4 w-2/5 animate-pulse rounded-sm bg-surface-container-high" />
                <div className="h-3.5 w-1/3 animate-pulse rounded-sm bg-surface-container-high" />
                <div className="h-3 w-1/2 animate-pulse rounded-sm bg-surface-container-high" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && !hasSearched && (
        <div className="rounded-md border border-dashed border-outline-variant bg-surface-container-lowest px-4 py-10 text-center">
          <p className="font-title text-title-md text-on-surface">
            Search the {activeSourceMeta.label} catalog
          </p>
          <p className="mt-1 font-body text-body-sm text-on-surface-variant">
            {source === "tidal"
              ? "Inspect normalized metadata, play audio directly from Tidal CDN, or save tagged FLAC and M4A files in your browser."
              : source === "netease"
                ? "Verify strict Non-VIP filtering and test direct NetEase CDN playback."
                : "Search public Archive.org audio recordings and test direct Archive CDN playback."}
          </p>
        </div>
      )}

      {!loading &&
        hasSearched &&
        !error &&
        tracks.length === 0 &&
        albums.length === 0 && (
          <div className="rounded-md border border-outline-variant bg-surface-container-lowest px-4 py-8 text-center font-body text-body-md text-on-surface-variant">
            No matching {source === "tidal" ? searchType : "tracks"} found on{" "}
            {activeSourceMeta.label} for &ldquo;{query}&rdquo;.
          </div>
        )}

      {!loading && tracks.length > 0 && (
        <ul aria-label="Track search results" className="flex flex-col gap-3">
          {tracks.map(renderTrackRow)}
        </ul>
      )}

      {!loading && albums.length > 0 && (
        <ul aria-label="Album search results" className="flex flex-col gap-4">
          {albums.map((album) => {
            const coverUrl = album.coverArt?.md || album.coverArt?.sm;
            const expanded = expandedAlbums[album.id];
            const isOpen = Boolean(
              expanded?.tracks || expanded?.loading || expanded?.error
            );

            return (
              <li
                key={album.id}
                className="rounded-md border border-outline-variant bg-surface-container p-4"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-4 sm:items-center">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest">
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
                        <div className="flex h-20 w-20 items-center justify-center text-outline">
                          <IconDisc className="h-7 w-7" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-title text-title-md text-on-surface">
                        {album.title}
                      </h3>
                      <p className="mt-0.5 truncate font-body text-body-sm text-on-surface-variant">
                        {album.albumArtist}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-mono-sm text-outline">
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
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-outline-variant bg-surface-container-low px-4 py-2 font-label text-label-lg text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span>
                      {expanded?.loading
                        ? "Loading tracks"
                        : expanded?.tracks
                          ? "Hide tracks"
                          : "View tracks"}
                    </span>
                    <IconChevronDown
                      className={`h-4 w-4 transition-transform duration-state-change ${
                        expanded?.tracks ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>

                {expanded?.error && (
                  <div
                    role="alert"
                    className="mt-3 rounded-md border border-error bg-error-container px-3.5 py-2.5 text-body-sm text-on-error-container"
                  >
                    {expanded.error}
                  </div>
                )}

                {expanded?.tracks && expanded.tracks.length > 0 && (
                  <ul
                    aria-label={`Tracks in ${album.title}`}
                    className="mt-4 flex flex-col gap-2.5 border-t border-outline-variant pt-4"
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
