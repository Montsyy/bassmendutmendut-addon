"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { usePlayer } from "./PlayerContext";
import { attachDashStream, type DashPlaybackController } from "./dash-audio";
import {
  IconAlertCircle,
  IconClose,
  IconDisc,
  IconMusic,
  IconPause,
  IconPlay,
  IconQueueList,
  IconSkipBack,
  IconSkipForward,
  IconSpinner,
  IconTrash,
  IconVolumeHigh,
  IconVolumeLow,
  IconVolumeMute,
} from "./icons";
import type {
  AddonStream,
  CatalogSource,
  NormalizedTrack,
} from "./types";
import type {
  LyricsProviderOption,
  LyricsResult,
} from "@/lib/lyrics";

export interface ActivePlayback {
  track: NormalizedTrack;
  stream: AddonStream;
  source?: CatalogSource;
  fallbackStage?: "none" | "lossless" | "high";
  fallbackNotice?: string | null;
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "--:--";
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function getSourceBadge(source: CatalogSource): {
  label: string;
  className: string;
} {
  switch (source) {
    case "netease":
      return {
        label: "NetEase",
        className:
          "bg-warning-container text-on-warning-container border border-warning/30",
      };
    case "archive":
      return {
        label: "Archive",
        className:
          "bg-success-container text-on-success-container border border-success/30",
      };
    case "tidal":
    default:
      return {
        label: "Tidal",
        className:
          "bg-secondary-container text-on-secondary-container border border-primary/25",
      };
  }
}

function isTextEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (tag === "INPUT") {
    const inputType = (el as HTMLInputElement).type?.toLowerCase() ?? "text";
    return !["range", "button", "checkbox", "radio", "submit", "reset"].includes(
      inputType
    );
  }
  return (el as HTMLElement).isContentEditable === true;
}

function isRangeInputElement(el: Element | null): boolean {
  if (!el || el.tagName !== "INPUT") return false;
  return (el as HTMLInputElement).type?.toLowerCase() === "range";
}

function isInteractiveSpaceTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "BUTTON" || tag === "A") {
    return true;
  }
  const role = el.getAttribute("role");
  return role === "button" || role === "tab";
}

function CoverThumbnail({
  src,
  alt,
  size,
}: {
  src: string | null;
  alt: string;
  size: 40 | 48;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && failedSrc !== src);
  const sizeClass = size === 48 ? "h-12 w-12" : "h-10 w-10";

  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-md border border-outline-variant bg-surface-container`}
    >
      {showImage && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          width={size}
          height={size}
          onError={() => setFailedSrc(src)}
          className={`${sizeClass} object-cover`}
        />
      ) : (
        <div
          className={`flex ${sizeClass} items-center justify-center text-outline`}
        >
          <IconDisc className={size === 48 ? "h-5 w-5" : "h-4 w-4"} />
        </div>
      )}
    </div>
  );
}

export function AudioPlayerBar() {
  const {
    queue,
    currentIndex,
    currentItem,
    isPlaying,
    setIsPlaying,
    isResolvingStream,
    volume,
    isMuted,
    isQueueOpen,
    setIsQueueOpen,
    playerError,
    setPlayerError,
    playerNotice,
    restartNonce,
    resumeNonce,
    jumpToQueueIndex,
    removeQueueItem,
    clearQueue,
    closePlayer,
    nextTrack,
    previousTrack,
    setVolume,
    toggleMute,
    requestTidalHighFallback,
  } = usePlayer();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dashControllerRef = useRef<DashPlaybackController | null>(null);
  const cleaningUpRef = useRef(false);
  const [timeState, setTimeState] = useState<{
    uid: string | null;
    currentTime: number;
    duration: number;
  }>({ uid: null, currentTime: 0, duration: 0 });
  const [isLyricsOpen, setIsLyricsOpen] = useState(false);
  const [lyricsProvider, setLyricsProvider] =
    useState<LyricsProviderOption>("auto");
  const [lyricsData, setLyricsData] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const streamUrl = currentItem?.stream?.streamUrl ?? null;
  const streamManifest = currentItem?.stream?.manifest ?? "none";
  const activeUid = currentItem?.uid ?? null;
  const trackDuration = currentItem?.track.duration ?? 0;

  // Fetch singable lyrics when the lyrics drawer is open
  useEffect(() => {
    if (!isLyricsOpen || !currentItem) return;

    const controller = new AbortController();
    const { title, artist, album, duration: dur } = currentItem.track;

    const loadLyrics = async () => {
      setLyricsLoading(true);
      setLyricsError(null);
      try {
        const url = new URL("/api/public/lyrics", window.location.origin);
        url.searchParams.set("title", title);
        url.searchParams.set("artist", artist);
        if (album) url.searchParams.set("album", album);
        if (dur && Number.isFinite(dur) && dur > 0) {
          url.searchParams.set("duration", String(Math.round(dur)));
        }
        url.searchParams.set("provider", lyricsProvider);

        const res = await fetch(url.toString(), {
          cache: "default",
          signal: controller.signal,
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as {
            message?: string;
          } | null;
          throw new Error(
            errBody?.message || "Lirik tidak ditemukan untuk lagu ini."
          );
        }
        const data = (await res.json()) as LyricsResult;
        if (!controller.signal.aborted) {
          setLyricsData(data);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setLyricsData(null);
        setLyricsError(
          err instanceof Error
            ? err.message
            : "Gagal memuat lirik dari penyedia."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLyricsLoading(false);
        }
      }
    };

    void loadLyrics();
    return () => {
      controller.abort();
    };
  }, [isLyricsOpen, currentItem, lyricsProvider]);

  const currentTime = timeState.uid === activeUid ? timeState.currentTime : 0;
  const duration =
    timeState.uid === activeUid && timeState.duration > 0
      ? timeState.duration
      : trackDuration > 0
        ? trackDuration
        : 0;

  const updateMediaPositionState = useCallback(
    (pos: number, dur: number, rate = 1) => {
      if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
        return;
      }
      if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(pos)) {
        return;
      }
      try {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: rate > 0 ? rate : 1,
          position: Math.max(0, Math.min(pos, dur)),
        });
      } catch {
        // Some browsers do not support setPositionState
      }
    },
    []
  );

  // Sync volume & mute to HTMLAudioElement
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = isMuted;
  }, [volume, isMuted, streamUrl]);

  // Load and auto-play whenever resolved streamUrl or manifest type changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let cancelled = false;

    if (dashControllerRef.current) {
      dashControllerRef.current.cleanup();
      dashControllerRef.current = null;
    }

    if (!streamUrl) {
      cleaningUpRef.current = true;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }

    cleaningUpRef.current = false;
    audio.volume = volume;
    audio.muted = isMuted;

    const startPlayback = async () => {
      if (streamManifest === "dash") {
        const controller = await attachDashStream({
          audio,
          mpdUrl: streamUrl,
          segmentProxyBaseUrl: "/api/public/dash-segment",
          onUnsupportedOrError: () => {
            if (cancelled || !activeUid) return;
            const stage = currentItem?.fallbackStage ?? "none";
            if (stage === "none") {
              requestTidalHighFallback(
                activeUid,
                "Browser gagal memutar DASH Hi-Res FLAC, beralih ke AAC 320 kbps.",
                "high"
              );
            } else {
              setIsPlaying(false);
              setPlayerError(
                "Browser tidak mendukung pemutaran audio DASH FLAC ini."
              );
            }
          },
        });
        if (cancelled) {
          controller?.cleanup();
          return;
        }
        dashControllerRef.current = controller;
        if (controller) {
          void audio.play().catch(() => {
            // Browser autoplay policy may require explicit user gesture
          });
        }
      } else {
        audio.src = streamUrl;
        audio.load();
        void audio.play().catch(() => {
          // Browser autoplay policy may require explicit user gesture
        });
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
      cleaningUpRef.current = true;
      if (dashControllerRef.current) {
        dashControllerRef.current.cleanup();
        dashControllerRef.current = null;
      }
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
    // volume and isMuted are synced in a dedicated effect so slider changes do not reload src
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamUrl, streamManifest]);

  // Handle previousTrack restart on index 0
  useEffect(() => {
    if (restartNonce === 0) return;
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    audio.currentTime = 0;
    void audio.play().catch(() => {
      // Ignore autoplay block
    });
  }, [restartNonce, streamUrl]);

  // Handle playNow on already-active track
  useEffect(() => {
    if (resumeNonce === 0) return;
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    if (audio.paused) {
      void audio.play().catch(() => {
        setPlayerError(
          "Pemutaran tidak dapat dimulai otomatis. Tekan tombol Putar."
        );
      });
    }
  }, [resumeNonce, streamUrl, setPlayerError]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    if (audio.paused) {
      setPlayerError(null);
      void audio.play().catch(() => {
        setPlayerError(
          "Browser memblokir pemutaran otomatis. Tekan tombol Putar sekali lagi."
        );
      });
    } else {
      audio.pause();
    }
  }, [streamUrl, setPlayerError]);

  const seekTo = useCallback(
    (targetTime: number) => {
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(targetTime)) return;
      const maxDur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : duration;
      const clamped =
        maxDur > 0
          ? Math.max(0, Math.min(maxDur, targetTime))
          : Math.max(0, targetTime);
      audio.currentTime = clamped;
      setTimeState((prev) => ({
        uid: activeUid,
        currentTime: clamped,
        duration:
          prev.uid === activeUid && prev.duration > 0 ? prev.duration : maxDur,
      }));
      if (maxDur > 0) {
        updateMediaPositionState(clamped, maxDur, audio.playbackRate || 1);
      }
    },
    [activeUid, duration, updateMediaPositionState]
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      seekTo(audio.currentTime + deltaSeconds);
    },
    [seekTo]
  );

  // Global keyboard shortcuts (cleaned up on unmount)
  useEffect(() => {
    if (!currentItem) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (e.key === "Escape" && (isQueueOpen || isLyricsOpen)) {
        e.preventDefault();
        setIsQueueOpen(false);
        setIsLyricsOpen(false);
        return;
      }

      const targetEl = e.target instanceof Element ? e.target : null;
      const activeEl =
        typeof document !== "undefined" ? document.activeElement : null;

      if (isTextEditableElement(targetEl) || isTextEditableElement(activeEl)) {
        return;
      }

      const onRangeSlider =
        isRangeInputElement(targetEl) || isRangeInputElement(activeEl);

      if (e.key === " " || e.code === "Space") {
        if (
          isInteractiveSpaceTarget(targetEl) ||
          isInteractiveSpaceTarget(activeEl)
        ) {
          return;
        }
        e.preventDefault();
        togglePlay();
        return;
      }

      if (e.key === "ArrowLeft" || e.code === "ArrowLeft") {
        if (e.shiftKey) {
          e.preventDefault();
          previousTrack();
          return;
        }
        if (onRangeSlider) return;
        e.preventDefault();
        seekBy(-5);
        return;
      }

      if (e.key === "ArrowRight" || e.code === "ArrowRight") {
        if (e.shiftKey) {
          e.preventDefault();
          nextTrack();
          return;
        }
        if (onRangeSlider) return;
        e.preventDefault();
        seekBy(5);
        return;
      }

      if (e.key === "m" || e.key === "M" || e.code === "KeyM") {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    currentItem,
    isQueueOpen,
    isLyricsOpen,
    setIsQueueOpen,
    togglePlay,
    previousTrack,
    nextTrack,
    seekBy,
    toggleMute,
  ]);

  // Media Session API: metadata sync
  const metaTitle = currentItem?.track.title ?? "";
  const metaArtist = currentItem?.track.artist ?? "";
  const metaAlbum = currentItem?.track.album ?? "";
  const metaCover = currentItem?.track.coverUrl ?? null;

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }

    if (!activeUid) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      } catch {
        // Ignore unsupported browsers
      }
      return;
    }

    if (typeof MediaMetadata !== "undefined") {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: metaTitle,
          artist: metaArtist,
          album: metaAlbum,
          artwork: metaCover ? [{ src: metaCover }] : [],
        });
      } catch {
        // Ignore metadata errors
      }
    }
  }, [activeUid, metaTitle, metaArtist, metaAlbum, metaCover]);

  // Media Session API: playback state sync
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    if (!activeUid) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // Ignore
    }
  }, [activeUid, isPlaying]);

  // Media Session API: action handlers
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    if (!activeUid) return;

    const ms = navigator.mediaSession;
    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Some actions are unsupported on certain platforms
      }
    };

    setHandler("play", () => {
      const audio = audioRef.current;
      if (audio) {
        void audio.play().catch(() => {});
      }
    });
    setHandler("pause", () => {
      audioRef.current?.pause();
    });
    setHandler("previoustrack", () => {
      previousTrack();
    });
    setHandler("nexttrack", () => {
      nextTrack();
    });
    setHandler("seekbackward", (details) => {
      const offset = details.seekOffset ?? 5;
      seekBy(-offset);
    });
    setHandler("seekforward", (details) => {
      const offset = details.seekOffset ?? 5;
      seekBy(offset);
    });
    setHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        seekTo(details.seekTime);
      }
    });

    return () => {
      const actions: MediaSessionAction[] = [
        "play",
        "pause",
        "previoustrack",
        "nexttrack",
        "seekbackward",
        "seekforward",
        "seekto",
      ];
      for (const action of actions) {
        setHandler(action, null);
      }
    };
  }, [activeUid, previousTrack, nextTrack, seekBy, seekTo]);

  let activeLyricIndex = -1;
  if (lyricsData?.synced && lyricsData.lines.length > 0) {
    const posMs = currentTime * 1000 + 250;
    for (let i = 0; i < lyricsData.lines.length; i++) {
      if (lyricsData.lines[i].timeMs <= posMs) {
        activeLyricIndex = i;
      } else {
        break;
      }
    }
  }

  useEffect(() => {
    if (isLyricsOpen && activeLyricIndex >= 0 && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [isLyricsOpen, activeLyricIndex]);

  if (queue.length === 0 || !currentItem) {
    return null;
  }

  const { track, stream } = currentItem;
  const sourceBadge = getSourceBadge(track.source);
  const qualityLabel = stream?.qualityLabel || track.qualityLabel;
  const seekMax = duration > 0 ? duration : 1;
  const seekValue = Math.min(currentTime, seekMax);
  const seekPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const volumePct = isMuted ? 0 : Math.round(volume * 100);
  const hasNext = currentIndex + 1 < queue.length;

  return (
    <aside
      aria-label="Pemutar audio global"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant bg-surface-container-lowest/95 shadow-lg backdrop-blur"
    >
      {/* Singable Lyrics Drawer */}
      {isLyricsOpen && (
        <div
          id="player-lyrics-drawer"
          role="region"
          aria-label="Lirik lagu tersinkronisasi"
          className="absolute inset-x-0 bottom-full border-t border-outline-variant bg-surface-container-lowest/95 shadow-lg backdrop-blur"
        >
          <div className="mx-auto max-w-[1200px] px-4 py-3 sm:px-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <IconMusic className="h-4 w-4 text-primary shrink-0" />
                <h2 className="font-headline text-title-md text-on-surface">
                  Lirik Lagu
                </h2>
                {lyricsData?.attribution && (
                  <span className="rounded-sm bg-surface-container-high px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant">
                    {lyricsData.attribution}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "auto", label: "Auto" },
                    { id: "lrclib", label: "LRCLIB" },
                    { id: "unison", label: "Unison" },
                    { id: "lrcred", label: "LRC.red" },
                  ] as const
                ).map((prov) => (
                  <button
                    key={prov.id}
                    type="button"
                    aria-pressed={lyricsProvider === prov.id}
                    onClick={() => setLyricsProvider(prov.id)}
                    className={`min-h-[36px] rounded-md border px-2.5 py-1 font-label text-label-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      lyricsProvider === prov.id
                        ? "border-primary bg-secondary-container text-on-secondary-container"
                        : "border-outline-variant bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
                    }`}
                  >
                    {prov.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setIsLyricsOpen(false)}
                  aria-label="Tutup lirik"
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-outline-variant bg-surface-container text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <IconClose className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto px-1 py-2">
              {lyricsLoading && (
                <div className="flex items-center gap-2 py-6 text-body-sm text-on-surface-variant">
                  <IconSpinner className="h-4 w-4 animate-spin text-primary shrink-0" />
                  <span>Mengambil lirik tersinkronisasi...</span>
                </div>
              )}

              {!lyricsLoading && lyricsError && (
                <div className="py-6 text-body-sm text-on-surface-variant">
                  {lyricsError} Coba pilih penyedia lirik lain di kanan atas.
                </div>
              )}

              {!lyricsLoading && !lyricsError && lyricsData?.synced && (
                <div className="flex flex-col gap-1">
                  {lyricsData.lines.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    return (
                      <button
                        key={`${line.timeMs}-${idx}`}
                        ref={isActive ? activeLyricRef : undefined}
                        type="button"
                        onClick={() => seekTo(line.timeMs / 1000)}
                        className={`w-full rounded-md px-3 py-1.5 text-left transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? "bg-secondary-container font-title text-title-md text-on-secondary-container"
                            : "font-body text-body-md text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                        }`}
                      >
                        {line.text || "..."}
                      </button>
                    );
                  })}
                </div>
              )}

              {!lyricsLoading &&
                !lyricsError &&
                lyricsData &&
                !lyricsData.synced &&
                lyricsData.plainLyrics && (
                  <pre className="whitespace-pre-wrap font-body text-body-md leading-relaxed text-on-surface-variant">
                    {lyricsData.plainLyrics}
                  </pre>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Queue Popover Drawer */}
      {isQueueOpen && (
        <div
          id="player-queue-drawer"
          role="region"
          aria-label="Daftar antrean pemutaran"
          className="absolute inset-x-0 bottom-full border-t border-outline-variant bg-surface-container-lowest/95 shadow-lg backdrop-blur"
        >
          <div className="mx-auto max-w-[1200px] px-4 py-3 sm:px-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
              <div className="flex items-center gap-2">
                <IconQueueList className="h-4 w-4 text-primary shrink-0" />
                <h2 className="font-headline text-title-md text-on-surface">
                  Antrean Pemutaran
                </h2>
                <span className="rounded-sm bg-surface-container-high px-2 py-0.5 font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {queue.length} lagu
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearQueue}
                  className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-md border border-outline-variant bg-surface-container px-3 py-1.5 font-label text-label-sm text-on-surface-variant transition-colors duration-state-change ease-state-change hover:border-error hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <IconTrash className="h-3.5 w-3.5 shrink-0" />
                  <span>Bersihkan Antrean</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsQueueOpen(false)}
                  aria-label="Tutup daftar antrean"
                  className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] items-center justify-center rounded-md border border-outline-variant bg-surface-container text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <IconClose className="h-4 w-4" />
                </button>
              </div>
            </div>

            <ol className="max-h-64 overflow-y-auto divide-y divide-outline-variant/60">
              {queue.map((item, idx) => {
                const isActive = idx === currentIndex;
                const itemBadge = getSourceBadge(item.track.source);
                return (
                  <li
                    key={item.uid}
                    className={`flex items-center justify-between gap-2 py-2 ${
                      isActive ? "bg-surface-container/80 rounded-md px-2" : "px-1"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => jumpToQueueIndex(idx)}
                      className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="w-5 shrink-0 text-center font-mono text-mono-sm text-outline tabular-nums">
                        {isActive ? (
                          <IconPlay className="mx-auto h-3.5 w-3.5 text-primary" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <CoverThumbnail
                        src={item.track.coverUrl}
                        alt={`Sampul ${item.track.title}`}
                        size={40}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-title text-body-md text-on-surface">
                            {item.track.title}
                          </span>
                          {isActive && (
                            <span className="rounded-sm bg-primary px-1.5 py-0.5 font-label text-label-sm text-on-primary">
                              Diputar
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 font-body text-body-sm text-on-surface-variant">
                          <span className="truncate">{item.track.artist}</span>
                          <span
                            className={`rounded-sm px-1.5 py-0.5 font-label text-label-sm ${itemBadge.className}`}
                          >
                            {itemBadge.label}
                          </span>
                        </div>
                      </div>
                      <span className="hidden sm:inline-block shrink-0 font-mono text-mono-sm text-outline tabular-nums">
                        {formatDuration(item.track.duration)}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => removeQueueItem(item.uid)}
                      aria-label={`Hapus ${item.track.title} dari antrean`}
                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-transparent text-on-surface-variant transition-colors duration-state-change ease-state-change hover:border-error hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <IconTrash className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {/* Top accent strip */}
      <div
        aria-hidden="true"
        className="h-0.5 w-full bg-gradient-to-r from-primary-container via-primary to-success"
      />

      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => {
          setIsPlaying(true);
          const audio = audioRef.current;
          if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
            updateMediaPositionState(
              audio.currentTime,
              audio.duration,
              audio.playbackRate || 1
            );
          }
        }}
        onPause={() => {
          setIsPlaying(false);
          const audio = audioRef.current;
          if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
            updateMediaPositionState(
              audio.currentTime,
              audio.duration,
              audio.playbackRate || 1
            );
          }
        }}
        onEnded={() => {
          if (currentIndex + 1 < queue.length) {
            nextTrack();
          } else {
            setIsPlaying(false);
          }
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          const nextTime = el.currentTime;
          setTimeState((prev) => ({
            uid: activeUid,
            currentTime: nextTime,
            duration:
              prev.uid === activeUid && prev.duration > 0
                ? prev.duration
                : Number.isFinite(el.duration) && el.duration > 0
                  ? el.duration
                  : trackDuration,
          }));
        }}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            const nextDur = el.duration;
            setTimeState({
              uid: activeUid,
              currentTime: el.currentTime,
              duration: nextDur,
            });
            updateMediaPositionState(
              el.currentTime,
              nextDur,
              el.playbackRate || 1
            );
          }
        }}
        onError={(e) => {
          if (cleaningUpRef.current || !e.currentTarget.getAttribute("src")) {
            return;
          }
          if (
            currentItem.track.source === "tidal" &&
            (currentItem.stream?.codec === "flac" ||
              currentItem.stream?.manifest === "dash") &&
            currentItem.fallbackStage !== "high"
          ) {
            requestTidalHighFallback(
              currentItem.uid,
              "Browser tidak mendukung FLAC langsung, dialihkan ke AAC 320 kbps.",
              "high"
            );
            return;
          }
          setIsPlaying(false);
          setPlayerError(
            "Browser gagal memutar stream audio ini. Pilih lagu lain atau periksa koneksi Anda."
          );
        }}
      />

      <div className="mx-auto max-w-[1200px] px-3 py-2.5 sm:px-6 sm:py-3">
        {(playerError || playerNotice) && (
          <div
            role={playerError ? "alert" : "status"}
            className={`mb-2 flex items-center gap-2 rounded-md border px-3 py-1.5 text-body-sm ${
              playerError
                ? "border-error bg-error-container text-on-error-container"
                : "border-warning bg-warning-container text-on-warning-container"
            }`}
          >
            <IconAlertCircle className="h-4 w-4 shrink-0" />
            <span className="min-w-0 truncate">
              {playerError || playerNotice}
            </span>
          </div>
        )}

        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {/* Track info + mobile utility actions */}
          <div className="flex min-w-0 items-center justify-between gap-2 lg:w-[300px] lg:shrink-0">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <CoverThumbnail
                src={track.coverUrl}
                alt={`Sampul ${track.album || track.title}`}
                size={48}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-title text-title-md text-on-surface">
                  {track.title}
                </div>
                <div className="truncate font-body text-body-sm text-on-surface-variant">
                  {track.artist}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-sm px-1.5 py-0.5 font-label text-label-sm ${sourceBadge.className}`}
                  >
                    {sourceBadge.label}
                  </span>
                  <span className="truncate rounded-sm border border-outline-variant bg-surface-container px-1.5 py-0.5 font-mono text-mono-sm text-on-surface-variant">
                    {qualityLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* Mobile-only Queue + Close buttons on row 1 */}
            <div className="flex shrink-0 items-center gap-1 lg:hidden">
              <button
                type="button"
                onClick={() => setIsQueueOpen(!isQueueOpen)}
                aria-expanded={isQueueOpen}
                aria-controls="player-queue-drawer"
                aria-label={`Buka antrean (${queue.length} lagu)`}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-2.5 font-label text-label-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isQueueOpen
                    ? "border-primary bg-secondary-container text-on-secondary-container"
                    : "border-outline-variant bg-surface-container text-on-surface hover:bg-surface-container-high"
                }`}
              >
                <IconQueueList className="h-4 w-4 shrink-0" />
                <span className="tabular-nums">{queue.length}</span>
              </button>
              <button
                type="button"
                onClick={closePlayer}
                aria-label="Tutup pemutar audio"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-outline-variant bg-surface-container text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Transport + Seek bar */}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center justify-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={previousTrack}
                aria-label="Lagu sebelumnya"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-outline-variant bg-surface-container text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <IconSkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                disabled={isResolvingStream || !streamUrl}
                aria-label={
                  isResolvingStream
                    ? "Memuat stream audio"
                    : isPlaying
                      ? "Jeda"
                      : "Putar"
                }
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-primary text-on-primary transition-colors duration-state-change ease-state-change hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
              >
                {isResolvingStream ? (
                  <IconSpinner className="h-4 w-4 animate-spin" />
                ) : isPlaying ? (
                  <IconPause className="h-4 w-4" />
                ) : (
                  <IconPlay className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={nextTrack}
                disabled={!hasNext}
                aria-label="Lagu berikutnya"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-outline-variant bg-surface-container text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-45"
              >
                <IconSkipForward className="h-4 w-4" />
              </button>
            </div>

            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="w-10 shrink-0 text-right font-mono text-mono-sm tabular-nums text-on-surface-variant">
                {formatDuration(currentTime)}
              </span>

              <input
                type="range"
                aria-label="Posisi pemutaran audio"
                min={0}
                max={seekMax}
                step={1}
                value={seekValue}
                disabled={!streamUrl}
                onChange={(e) => seekTo(Number(e.target.value))}
                style={{ "--seek-pct": `${seekPct}%` } as CSSProperties}
                className="player-seek h-11 w-full min-w-0"
              />

              <span className="w-10 shrink-0 font-mono text-mono-sm tabular-nums text-on-surface-variant">
                {formatDuration(duration)}
              </span>
            </div>
          </div>

          {/* Volume + Desktop Queue & Close */}
          <div className="flex items-center justify-between gap-2 lg:shrink-0 lg:justify-end">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-[200px] lg:w-[172px]">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? "Aktifkan suara" : "Bisukan suara"}
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-outline-variant bg-surface-container text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {isMuted || volumePct === 0 ? (
                  <IconVolumeMute className="h-4 w-4" />
                ) : volumePct < 50 ? (
                  <IconVolumeLow className="h-4 w-4" />
                ) : (
                  <IconVolumeHigh className="h-4 w-4" />
                )}
              </button>

              <input
                type="range"
                aria-label="Volume audio"
                min={0}
                max={100}
                step={1}
                value={volumePct}
                onChange={(e) => setVolume(Number(e.target.value) / 100)}
                style={{ "--seek-pct": `${volumePct}%` } as CSSProperties}
                className="player-seek h-11 w-full min-w-[64px]"
              />

              <span className="w-9 shrink-0 text-right font-mono text-mono-sm tabular-nums text-on-surface-variant">
                {volumePct}%
              </span>
            </div>

            <div className="hidden lg:flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !isLyricsOpen;
                  setIsLyricsOpen(next);
                  if (next) setIsQueueOpen(false);
                }}
                aria-expanded={isLyricsOpen}
                aria-controls="player-lyrics-drawer"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-3 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isLyricsOpen
                    ? "border-primary bg-secondary-container text-on-secondary-container"
                    : "border-outline-variant bg-surface-container text-on-surface hover:bg-surface-container-high"
                }`}
              >
                <IconMusic className="h-4 w-4 shrink-0" />
                <span>Lirik</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !isQueueOpen;
                  setIsQueueOpen(next);
                  if (next) setIsLyricsOpen(false);
                }}
                aria-expanded={isQueueOpen}
                aria-controls="player-queue-drawer"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-3 py-2 font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isQueueOpen
                    ? "border-primary bg-secondary-container text-on-secondary-container"
                    : "border-outline-variant bg-surface-container text-on-surface hover:bg-surface-container-high"
                }`}
              >
                <IconQueueList className="h-4 w-4 shrink-0" />
                <span className="tabular-nums">Antrean ({queue.length})</span>
              </button>

              <button
                type="button"
                onClick={closePlayer}
                aria-label="Tutup pemutar audio"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-outline-variant bg-surface-container text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
