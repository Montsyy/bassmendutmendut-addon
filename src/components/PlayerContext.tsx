"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AudioPlayerBar } from "./AudioPlayerBar";
import type {
  ApiErrorPayload,
  CatalogSource,
  PublicQualityOption,
  PublicSearchResponse,
  PublicStreamResponse,
  PublicTrack,
  QueueItem,
} from "./types";

const VOLUME_STORAGE_KEY = "mendut_player_volume";
const MUTED_STORAGE_KEY = "mendut_player_muted";
const QUALITY_STORAGE_KEY = "mendut_player_quality";

let queueUidSequence = 0;

function createQueueItem(track: PublicTrack): QueueItem {
  queueUidSequence += 1;
  return {
    uid: `q-${Date.now().toString(36)}-${queueUidSequence}`,
    track,
    stream: null,
    fallbackStage: "none",
  };
}

function isStreamExpired(expiresAt: string | undefined): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return false;
  return parsed <= Date.now() + 5000;
}

interface QueueState {
  queue: QueueItem[];
  currentIndex: number;
}

export interface PlayerContextValue {
  // Shared Public Search State (Tidal-only)
  searchSource: CatalogSource;
  searchQuery: string;
  searchResults: PublicTrack[];
  resultsSource: CatalogSource;
  hasSearched: boolean;
  searchLoading: boolean;
  searchError: string | null;
  importNotice: string | null;
  preferredQuality: PublicQualityOption;
  setPreferredQuality: (quality: PublicQualityOption) => void;
  setSearchSource: (source: CatalogSource) => void;
  setSearchQuery: (query: string) => void;
  runPublicSearch: (
    overrideQuery?: string,
    overrideSource?: CatalogSource
  ) => Promise<void>;
  importPlaylistUrl: (rawUrl: string) => Promise<void>;

  // Playback & Queue State
  queue: QueueItem[];
  currentIndex: number;
  currentItem: QueueItem | null;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  isResolvingStream: boolean;
  resolvingTrackKey: string | null;
  volume: number;
  isMuted: boolean;
  isQueueOpen: boolean;
  setIsQueueOpen: (open: boolean) => void;
  playerError: string | null;
  setPlayerError: (error: string | null) => void;
  playerNotice: string | null;
  setPlayerNotice: (notice: string | null) => void;
  restartNonce: number;
  resumeNonce: number;

  // Actions
  playNow: (track: PublicTrack) => void;
  playNext: (track: PublicTrack) => void;
  addToQueue: (track: PublicTrack) => void;
  playAll: (tracks: PublicTrack[]) => void;
  jumpToQueueIndex: (index: number) => void;
  removeQueueItem: (uid: string) => void;
  clearQueue: () => void;
  closePlayer: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  setVolume: (nextVol: number) => void;
  toggleMute: () => void;
  requestTidalHighFallback: (
    uid: string,
    notice: string,
    nextStage?: "lossless" | "high"
  ) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  // Shared public search state
  const [searchSource, setSearchSourceState] =
    useState<CatalogSource>("tidal");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<PublicTrack[]>([]);
  const [resultsSource, setResultsSource] = useState<CatalogSource>("tidal");
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [preferredQuality, setPreferredQualityState] =
    useState<PublicQualityOption>("max");
  const searchAbortRef = useRef<AbortController | null>(null);

  // Playback & queue state
  const [queueState, setQueueState] = useState<QueueState>({
    queue: [],
    currentIndex: -1,
  });
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [resolvingState, setResolvingState] = useState<{
    uid: string;
    trackKey: string;
  } | null>(null);
  const [volume, setVolumeState] = useState<number>(0.85);
  const [isMuted, setIsMutedState] = useState<boolean>(false);
  const [isQueueOpen, setIsQueueOpen] = useState<boolean>(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [playerNotice, setPlayerNotice] = useState<string | null>(null);
  const [restartNonce, setRestartNonce] = useState<number>(0);
  const [resumeNonce, setResumeNonce] = useState<number>(0);

  const streamAbortRef = useRef<AbortController | null>(null);
  const streamSeqRef = useRef<number>(0);

  // Hydrate volume and mute preference on client mount to avoid SSR mismatch
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const savedVol = localStorage.getItem(VOLUME_STORAGE_KEY);
        if (savedVol !== null) {
          const parsed = Number.parseFloat(savedVol);
          if (Number.isFinite(parsed)) {
            setVolumeState(Math.max(0, Math.min(1, parsed)));
          }
        }
        const savedMuted = localStorage.getItem(MUTED_STORAGE_KEY);
        if (savedMuted === "true") {
          setIsMutedState(true);
        } else if (savedMuted === "false") {
          setIsMutedState(false);
        }
        const savedQuality = localStorage.getItem(QUALITY_STORAGE_KEY);
        if (
          savedQuality === "max" ||
          savedQuality === "lossless" ||
          savedQuality === "high"
        ) {
          setPreferredQualityState(savedQuality);
        }
      } catch {
        // Ignore storage access failures in private browsing modes
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Abort any in-flight requests on provider unmount
  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      streamAbortRef.current?.abort();
    };
  }, []);

  const currentItem = useMemo(() => {
    const { queue, currentIndex } = queueState;
    if (currentIndex < 0 || currentIndex >= queue.length) return null;
    return queue[currentIndex];
  }, [queueState]);

  const setSearchSource = useCallback(() => {
    setSearchSourceState("tidal");
    setSearchError(null);
  }, []);

  const setPreferredQuality = useCallback((quality: PublicQualityOption) => {
    setPreferredQualityState(quality);
    setPlayerError(null);
    setPlayerNotice(null);
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, quality);
    } catch {
      // Ignore storage errors
    }
    // Re-resolve active and queued tracks in the newly chosen quality tier.
    setQueueState((prev) => ({
      ...prev,
      queue: prev.queue.map((item) => ({
        ...item,
        stream: null,
        fallbackStage: "none",
      })),
    }));
  }, []);

  const runPublicSearch = useCallback(
    async (overrideQuery?: string) => {
      const targetQuery = (overrideQuery ?? searchQuery).trim();
      const targetSource: CatalogSource = "tidal";

      if (!targetQuery) {
        setSearchError(
          "Masukkan judul lagu atau nama artis terlebih dahulu sebelum mencari."
        );
        return;
      }

      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setSearchLoading(true);
      setSearchError(null);
      setImportNotice(null);

      try {
        const url = `/api/public/search?q=${encodeURIComponent(targetQuery)}&source=${targetSource}&limit=16`;
        const res = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });

        const payload = (await res.json().catch(() => ({}))) as Partial<
          PublicSearchResponse
        > &
          ApiErrorPayload;

        if (!res.ok) {
          throw new Error(
            payload.message ||
              payload.error ||
              `Pencarian Tidal gagal (HTTP ${res.status}). Silakan coba lagi.`
          );
        }

        const tracks = Array.isArray(payload.tracks) ? payload.tracks : [];
        setSearchResults(tracks);
        setResultsSource("tidal");
        setHasSearched(true);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        setSearchError(
          err instanceof Error
            ? err.message
            : "Gagal terhubung ke layanan pencarian Tidal. Periksa koneksi lalu coba lagi."
        );
      } finally {
        if (searchAbortRef.current === controller) {
          setSearchLoading(false);
        }
      }
    },
    [searchQuery]
  );

  const importPlaylistUrl = useCallback(async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setSearchError("Tempel tautan playlist atau album terlebih dahulu.");
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchLoading(true);
    setSearchError(null);
    setImportNotice(null);

    try {
      const res = await fetch("/api/public/import-playlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
        cache: "no-store",
        signal: controller.signal,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        playlistTitle?: string;
        tracks?: PublicTrack[];
        totalExtracted?: number;
        matchedCount?: number;
      } & ApiErrorPayload;

      if (!res.ok) {
        throw new Error(
          payload.message ||
            payload.error ||
            `Gagal mengimpor playlist (HTTP ${res.status}).`
        );
      }

      const tracks = Array.isArray(payload.tracks) ? payload.tracks : [];
      setSearchResults(tracks);
      setResultsSource("tidal");
      setHasSearched(true);

      if (tracks.length > 0) {
        setQueueState((prev) => {
          const newItems = tracks.map(createQueueItem);
          if (prev.queue.length === 0) {
            return { queue: newItems, currentIndex: 0 };
          }
          return {
            queue: [...prev.queue, ...newItems],
            currentIndex: prev.currentIndex,
          };
        });

        const titleLabel = payload.playlistTitle || "Playlist";
        setImportNotice(
          `Berhasil mengimpor ${payload.matchedCount ?? tracks.length} dari ${payload.totalExtracted ?? tracks.length} lagu (${titleLabel}) ke antrean.`
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      setSearchError(
        err instanceof Error
          ? err.message
          : "Gagal mengimpor playlist. Pastikan tautan bersifat publik."
      );
    } finally {
      if (searchAbortRef.current === controller) {
        setSearchLoading(false);
      }
    }
  }, []);
  const currentUid = currentItem?.uid ?? null;
  const currentSource = currentItem?.track.source ?? null;
  const currentTrackId = currentItem?.track.id ?? null;
  const currentStreamUrl = currentItem?.stream?.streamUrl ?? null;
  const currentExpiresAt = currentItem?.stream?.expiresAt;
  const currentFallbackStage = currentItem?.fallbackStage ?? "none";

  useEffect(() => {
    if (!currentUid || !currentSource || !currentTrackId) {
      streamAbortRef.current?.abort();
      return;
    }

    const needsResolve =
      !currentStreamUrl || isStreamExpired(currentExpiresAt);
    if (!needsResolve) {
      return;
    }

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    const reqSeq = ++streamSeqRef.current;

    const qualityParam: PublicQualityOption =
      currentFallbackStage === "high"
        ? "high"
        : currentFallbackStage === "lossless"
          ? "lossless"
          : preferredQuality;
    const trackKey = `${currentSource}:${currentTrackId}`;

    const resolveStream = async () => {
      await Promise.resolve();
      if (reqSeq !== streamSeqRef.current || controller.signal.aborted) {
        return;
      }

      setResolvingState({ uid: currentUid, trackKey });
      setPlayerError(null);

      try {
        const url = `/api/public/stream?source=${encodeURIComponent(currentSource)}&id=${encodeURIComponent(currentTrackId)}&quality=${encodeURIComponent(qualityParam)}`;
        const res = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });

        const payload = (await res.json().catch(() => ({}))) as Partial<
          PublicStreamResponse
        > &
          ApiErrorPayload;

        if (!res.ok || !payload.streamUrl) {
          throw new Error(
            payload.message ||
              payload.error ||
              `Gagal mengambil URL stream audio (HTTP ${res.status}). Coba lagu lain atau ganti jalur.`
          );
        }

        if (reqSeq !== streamSeqRef.current || controller.signal.aborted) {
          return;
        }

        const resolvedStream: PublicStreamResponse = {
          id: payload.id ?? currentTrackId,
          source: payload.source ?? currentSource,
          streamUrl: payload.streamUrl,
          qualityLabel: payload.qualityLabel ?? "Direct CDN",
          codec: payload.codec ?? "aac",
          mimeType: payload.mimeType ?? "audio/mp4",
          manifest: payload.manifest === "dash" ? "dash" : "none",
          expiresAt:
            payload.expiresAt ?? new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        };

        setQueueState((prev) => ({
          ...prev,
          queue: prev.queue.map((item) =>
            item.uid === currentUid ? { ...item, stream: resolvedStream } : item
          ),
        }));
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (reqSeq !== streamSeqRef.current) {
          return;
        }
        setIsPlaying(false);
        setPlayerError(
          err instanceof Error
            ? err.message
            : "Gagal memuat stream dari CDN upstream. Pilih lagu berikutnya atau coba lagi."
        );
      } finally {
        if (reqSeq === streamSeqRef.current) {
          setResolvingState(null);
        }
      }
    };

    void resolveStream();

    return () => {
      controller.abort();
    };
  }, [
    currentUid,
    currentSource,
    currentTrackId,
    currentStreamUrl,
    currentExpiresAt,
    currentFallbackStage,
    preferredQuality,
  ]);

  const isResolvingStream = Boolean(
    currentUid &&
      resolvingState?.uid === currentUid &&
      (!currentStreamUrl || isStreamExpired(currentExpiresAt))
  );
  const resolvingTrackKey = isResolvingStream
    ? (resolvingState?.trackKey ?? null)
    : null;

  const playNow = useCallback((track: PublicTrack) => {
    setPlayerError(null);
    setPlayerNotice(null);

    let sameTrackActive = false;

    setQueueState((prev) => {
      const { queue, currentIndex } = prev;
      if (queue.length === 0) {
        return {
          queue: [createQueueItem(track)],
          currentIndex: 0,
        };
      }

      const active =
        currentIndex >= 0 && currentIndex < queue.length
          ? queue[currentIndex]
          : null;
      if (
        active &&
        active.track.source === track.source &&
        active.track.id === track.id
      ) {
        sameTrackActive = true;
        return prev;
      }

      const existingIdx = queue.findIndex(
        (item) =>
          item.track.source === track.source && item.track.id === track.id
      );
      if (existingIdx !== -1) {
        return {
          queue,
          currentIndex: existingIdx,
        };
      }

      const insertAt = currentIndex >= 0 ? currentIndex + 1 : queue.length;
      const nextQueue = [
        ...queue.slice(0, insertAt),
        createQueueItem(track),
        ...queue.slice(insertAt),
      ];
      return {
        queue: nextQueue,
        currentIndex: insertAt,
      };
    });

    if (sameTrackActive) {
      setResumeNonce((n) => n + 1);
    }
  }, []);

  const playNext = useCallback((track: PublicTrack) => {
    setQueueState((prev) => {
      const { queue, currentIndex } = prev;
      if (queue.length === 0) {
        return {
          queue: [createQueueItem(track)],
          currentIndex: 0,
        };
      }
      const insertAt = currentIndex >= 0 ? currentIndex + 1 : 0;
      const nextQueue = [
        ...queue.slice(0, insertAt),
        createQueueItem(track),
        ...queue.slice(insertAt),
      ];
      return {
        queue: nextQueue,
        currentIndex,
      };
    });
  }, []);

  const addToQueue = useCallback((track: PublicTrack) => {
    setQueueState((prev) => {
      const { queue, currentIndex } = prev;
      if (queue.length === 0) {
        return {
          queue: [createQueueItem(track)],
          currentIndex: 0,
        };
      }
      return {
        queue: [...queue, createQueueItem(track)],
        currentIndex,
      };
    });
  }, []);

  const playAll = useCallback((tracks: PublicTrack[]) => {
    if (tracks.length === 0) return;
    setPlayerError(null);
    setPlayerNotice(null);
    setQueueState({
      queue: tracks.map((track) => createQueueItem(track)),
      currentIndex: 0,
    });
  }, []);

  const jumpToQueueIndex = useCallback((index: number) => {
    setPlayerError(null);
    setPlayerNotice(null);
    setQueueState((prev) => {
      if (index < 0 || index >= prev.queue.length) return prev;
      if (index === prev.currentIndex) {
        return prev;
      }
      return {
        queue: prev.queue,
        currentIndex: index,
      };
    });
  }, []);

  const removeQueueItem = useCallback((uid: string) => {
    let becameEmpty = false;
    setQueueState((prev) => {
      const idx = prev.queue.findIndex((item) => item.uid === uid);
      if (idx === -1) return prev;

      const nextQueue = prev.queue.filter((item) => item.uid !== uid);
      if (nextQueue.length === 0) {
        becameEmpty = true;
        return { queue: [], currentIndex: -1 };
      }

      if (idx < prev.currentIndex) {
        return { queue: nextQueue, currentIndex: prev.currentIndex - 1 };
      }

      if (idx === prev.currentIndex) {
        return {
          queue: nextQueue,
          currentIndex: Math.min(idx, nextQueue.length - 1),
        };
      }

      return { queue: nextQueue, currentIndex: prev.currentIndex };
    });

    if (becameEmpty) {
      streamAbortRef.current?.abort();
      setIsPlaying(false);
      setIsQueueOpen(false);
      setPlayerError(null);
      setPlayerNotice(null);
      setResolvingState(null);
    }
  }, []);

  const clearQueue = useCallback(() => {
    streamAbortRef.current?.abort();
    streamSeqRef.current += 1;
    setQueueState({ queue: [], currentIndex: -1 });
    setIsPlaying(false);
    setIsQueueOpen(false);
    setPlayerError(null);
    setPlayerNotice(null);
    setResolvingState(null);
  }, []);

  const closePlayer = clearQueue;

  const nextTrack = useCallback(() => {
    setPlayerError(null);
    setPlayerNotice(null);
    setQueueState((prev) => {
      if (prev.currentIndex + 1 < prev.queue.length) {
        return {
          queue: prev.queue,
          currentIndex: prev.currentIndex + 1,
        };
      }
      return prev;
    });
  }, []);

  const previousTrack = useCallback(() => {
    setPlayerError(null);
    setPlayerNotice(null);
    let shouldRestart = false;
    setQueueState((prev) => {
      if (prev.currentIndex > 0) {
        return {
          queue: prev.queue,
          currentIndex: prev.currentIndex - 1,
        };
      }
      if (prev.currentIndex === 0) {
        shouldRestart = true;
      }
      return prev;
    });
    if (shouldRestart) {
      setRestartNonce((n) => n + 1);
    }
  }, []);

  const setVolume = useCallback(
    (nextVol: number) => {
      const clamped = Math.max(0, Math.min(1, nextVol));
      setVolumeState(clamped);
      try {
        localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
      } catch {
        // Ignore storage errors
      }
      if (clamped > 0 && isMuted) {
        setIsMutedState(false);
        try {
          localStorage.setItem(MUTED_STORAGE_KEY, "false");
        } catch {
          // Ignore storage errors
        }
      }
    },
    [isMuted]
  );

  const toggleMute = useCallback(() => {
    setIsMutedState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MUTED_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const requestTidalHighFallback = useCallback(
    (uid: string, notice: string, nextStage: "lossless" | "high" = "high") => {
      setPlayerError(null);
      setPlayerNotice(notice);
      setQueueState((prev) => ({
        ...prev,
        queue: prev.queue.map((item) =>
          item.uid === uid
            ? { ...item, fallbackStage: nextStage, stream: null }
            : item
        ),
      }));
    },
    []
  );

  const value = useMemo<PlayerContextValue>(
    () => ({
      searchSource,
      searchQuery,
      searchResults,
      resultsSource,
      hasSearched,
      searchLoading,
      searchError,
      importNotice,
      preferredQuality,
      setPreferredQuality,
      setSearchSource,
      setSearchQuery,
      runPublicSearch,
      importPlaylistUrl,
      queue: queueState.queue,
      currentIndex: queueState.currentIndex,
      currentItem,
      isPlaying,
      setIsPlaying,
      isResolvingStream,
      resolvingTrackKey,
      volume,
      isMuted,
      isQueueOpen,
      setIsQueueOpen,
      playerError,
      setPlayerError,
      playerNotice,
      setPlayerNotice,
      restartNonce,
      resumeNonce,
      playNow,
      playNext,
      addToQueue,
      playAll,
      jumpToQueueIndex,
      removeQueueItem,
      clearQueue,
      closePlayer,
      nextTrack,
      previousTrack,
      setVolume,
      toggleMute,
      requestTidalHighFallback,
    }),
    [
      searchSource,
      searchQuery,
      searchResults,
      resultsSource,
      hasSearched,
      searchLoading,
      searchError,
      importNotice,
      preferredQuality,
      setPreferredQuality,
      setSearchSource,
      runPublicSearch,
      importPlaylistUrl,
      queueState.queue,
      queueState.currentIndex,
      currentItem,
      isPlaying,
      isResolvingStream,
      resolvingTrackKey,
      volume,
      isMuted,
      isQueueOpen,
      playerError,
      playerNotice,
      restartNonce,
      resumeNonce,
      playNow,
      playNext,
      addToQueue,
      playAll,
      jumpToQueueIndex,
      removeQueueItem,
      clearQueue,
      closePlayer,
      nextTrack,
      previousTrack,
      setVolume,
      toggleMute,
      requestTidalHighFallback,
    ]
  );

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <AudioPlayerBar />
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error("usePlayer must be used within a PlayerProvider");
  }
  return ctx;
}
