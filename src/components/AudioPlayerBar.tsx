"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { attachDashStream, type DashPlaybackController } from "./dash-audio";
import {
  IconAlertCircle,
  IconClose,
  IconDisc,
  IconExternalLink,
  IconPause,
  IconPlay,
} from "./icons";
import type { AddonStream, NormalizedTrack } from "./types";

export interface ActivePlayback {
  track: NormalizedTrack;
  stream: AddonStream;
  fallbackNotice?: string | null;
}

interface AudioPlayerBarProps {
  playback: ActivePlayback | null;
  onFallbackToLossless: (track: NormalizedTrack, reason: string) => void;
  onClose: () => void;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function AudioPlayerBar({
  playback,
  onFallbackToLossless,
  onClose,
}: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dashControllerRef = useRef<DashPlaybackController | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !playback) return;

    let cancelled = false;
    setPlayerError(null);
    setCurrentTime(0);
    setDuration(playback.track.duration ?? 0);

    if (dashControllerRef.current) {
      dashControllerRef.current.cleanup();
      dashControllerRef.current = null;
    }

    const startPlayback = async () => {
      if (playback.stream.manifest === "dash") {
        const controller = await attachDashStream({
          audio,
          mpdUrl: playback.stream.url,
          onUnsupportedOrError: (reason) => {
            if (!cancelled) {
              onFallbackToLossless(playback.track, reason);
            }
          },
        });
        if (cancelled) {
          controller?.cleanup();
          return;
        }
        dashControllerRef.current = controller;
        if (controller) {
          audio.play().catch(() => {
            // Autoplay might be blocked if async took longer; user can press Play.
          });
        }
      } else {
        audio.src = playback.stream.url;
        audio.load();
        audio.play().catch(() => {
          // User can click Play manually if browser requires another gesture.
        });
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
      if (dashControllerRef.current) {
        dashControllerRef.current.cleanup();
        dashControllerRef.current = null;
      }
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, [playback, onFallbackToLossless]);

  if (!playback) return null;

  const { track, stream, fallbackNotice } = playback;
  const coverUrl = track.coverArt?.sm || track.coverArt?.md || track.artworkURL;
  const seekPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => {
        setPlayerError("Playback could not start in this browser.");
      });
    } else {
      audio.pause();
    }
  };

  const handleSeek = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(value)) return;
    audio.currentTime = value;
    setCurrentTime(value);
  };

  return (
    <aside
      aria-label="Audio player"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-strong)] bg-[var(--bg-surface)]/95 shadow-lg backdrop-blur"
    >
      <div
        aria-hidden="true"
        className="lane-accent-bar absolute inset-x-0 top-0"
        style={{ background: "var(--grad-brand)" }}
      />
      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onError={() => {
          if (stream.manifest === "none") {
            setPlayerError(
              "Browser failed to decode this direct CDN stream. Try opening the direct URL or switching quality to HIGH."
            );
          }
        }}
      />

      <div className="mx-auto max-w-5xl px-4 py-3 sm:px-6">
        {(playerError || fallbackNotice) && (
          <div className="mb-2 flex items-center gap-2 rounded-md border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-1.5 text-xs text-[var(--status-warn-text)]">
            <IconAlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 truncate">
              {playerError || fallbackNotice}
            </span>
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              {coverUrl ? (
                <Image
                  src={coverUrl}
                  alt={`${track.album || track.title} cover`}
                  width={48}
                  height={48}
                  unoptimized
                  className="h-12 w-12 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center text-[var(--text-muted)]">
                  <IconDisc className="h-5 w-5" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {track.title}
              </div>
              <div className="truncate text-xs text-[var(--text-secondary)]">
                {track.artist}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                <span>{stream.quality}</span>
                <span aria-hidden="true">/</span>
                <span>
                  {stream.manifest === "dash" ? "DASH CDN" : "Direct CDN"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-1 items-center gap-3 sm:max-w-md">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full btn-gradient"
            >
              {isPlaying ? (
                <IconPause className="h-4 w-4" />
              ) : (
                <IconPlay className="h-4 w-4" />
              )}
            </button>

            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {formatDuration(currentTime)}
            </span>

            <input
              type="range"
              aria-label="Seek audio position"
              min={0}
              max={duration > 0 ? duration : 1}
              step={1}
              value={Math.min(currentTime, duration > 0 ? duration : 1)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              style={{ "--seek-pct": `${seekPct}%` } as CSSProperties}
              className="player-seek h-11 w-full cursor-pointer"
            />

            <span className="w-10 shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {formatDuration(duration)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            <a
              href={stream.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
            >
              <span>Stream URL</span>
              <IconExternalLink className="h-3.5 w-3.5" />
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close audio player"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <IconClose className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
