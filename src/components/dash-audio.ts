export interface DashPlaybackController {
  cleanup: () => void;
}

interface ParsedMpd {
  mimeCodec: string;
  initUrl: string;
  segmentUrls: string[];
  durationSeconds: number | null;
}

function parseIsoDuration(iso: string | null): number | null {
  if (!iso) return null;
  const match =
    /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(
      iso.trim()
    );
  if (!match) return null;
  const hours = match[1] ? Number.parseFloat(match[1]) : 0;
  const mins = match[2] ? Number.parseFloat(match[2]) : 0;
  const secs = match[3] ? Number.parseFloat(match[3]) : 0;
  const total = hours * 3600 + mins * 60 + secs;
  return Number.isFinite(total) && total > 0 ? total : null;
}

function resolveTemplateUrl(
  template: string,
  baseUrl: string | null,
  vars: { repId: string; number: number; time: number }
): string {
  const replaced = template
    .replace(/\$RepresentationID\$/g, vars.repId)
    .replace(/\$Number(?:%0(\d+)d)?\$/g, (_m, width) => {
      const str = String(vars.number);
      return width ? str.padStart(Number.parseInt(width, 10), "0") : str;
    })
    .replace(/\$Time\$/g, String(vars.time));

  if (replaced.startsWith("http://") || replaced.startsWith("https://")) {
    return replaced;
  }
  if (baseUrl) {
    return new URL(replaced, baseUrl).toString();
  }
  return replaced;
}

export function normalizeDashMimeCodec(mimeType: string, codecs: string): string {
  const cleanMime = (mimeType || "audio/mp4").trim().toLowerCase();
  const normalizedCodecs = (codecs || "flac")
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      return trimmed.toLowerCase() === "flac" ? "flac" : trimmed;
    })
    .filter(Boolean)
    .join(",");

  return `${cleanMime}; codecs="${normalizedCodecs || "flac"}"`;
}

export function computeSegmentRepeatCount(params: {
  repeat: number;
  durationSeconds: number | null;
  timescale: number;
  segDuration: number;
  currentTime: number;
}): number {
  const { repeat, durationSeconds, timescale, segDuration, currentTime } = params;
  if (repeat >= 0) {
    return repeat + 1;
  }
  if (
    durationSeconds !== null &&
    Number.isFinite(durationSeconds) &&
    durationSeconds > 0 &&
    timescale > 0 &&
    segDuration > 0
  ) {
    const totalTicks = Math.round(durationSeconds * timescale);
    const remainingTicks = Math.max(segDuration, totalTicks - currentTime);
    return Math.min(10_000, Math.max(1, Math.ceil(remainingTicks / segDuration)));
  }
  return 1;
}

export function parseDashMpd(xmlText: string): ParsedMpd | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) {
    return null;
  }

  const mpdEl = doc.querySelector("MPD");
  const durationSeconds = parseIsoDuration(
    mpdEl?.getAttribute("mediaPresentationDuration") ?? null
  );

  const adaptationSet = doc.querySelector("AdaptationSet");
  const representation =
    adaptationSet?.querySelector("Representation") ??
    doc.querySelector("Representation");

  if (!representation) return null;

  const repId = representation.getAttribute("id") || "0";
  const mimeType =
    representation.getAttribute("mimeType") ||
    adaptationSet?.getAttribute("mimeType") ||
    "audio/mp4";
  const codecs =
    representation.getAttribute("codecs") ||
    adaptationSet?.getAttribute("codecs") ||
    "flac";
  const mimeCodec = normalizeDashMimeCodec(mimeType, codecs);

  const baseEl =
    representation.querySelector("BaseURL") ??
    adaptationSet?.querySelector("BaseURL") ??
    doc.querySelector("Period > BaseURL") ??
    mpdEl?.querySelector(":scope > BaseURL");
  const baseUrl = baseEl?.textContent?.trim() || null;

  const segTemplate =
    representation.querySelector("SegmentTemplate") ??
    adaptationSet?.querySelector("SegmentTemplate");
  if (!segTemplate) return null;

  const initTemplate = segTemplate.getAttribute("initialization");
  const mediaTemplate = segTemplate.getAttribute("media");
  if (!initTemplate || !mediaTemplate) return null;

  const startNumber = Number.parseInt(
    segTemplate.getAttribute("startNumber") || "1",
    10
  );
  const timescale = Number.parseInt(
    segTemplate.getAttribute("timescale") || "1",
    10
  );

  const initUrl = resolveTemplateUrl(initTemplate, baseUrl, {
    repId,
    number: startNumber,
    time: 0,
  });

  const segmentUrls: string[] = [];
  const timeline = segTemplate.querySelector("SegmentTimeline");

  if (timeline) {
    const sNodes = Array.from(timeline.querySelectorAll("S"));
    let currentNumber = startNumber;
    let currentTime = 0;

    for (const sNode of sNodes) {
      const tAttr = sNode.getAttribute("t");
      const dAttr = sNode.getAttribute("d");
      const rAttr = sNode.getAttribute("r");

      if (tAttr !== null) {
        currentTime = Number.parseInt(tAttr, 10);
      }
      const segDuration = dAttr ? Number.parseInt(dAttr, 10) : 0;
      const repeat = rAttr ? Number.parseInt(rAttr, 10) : 0;
      const count = computeSegmentRepeatCount({
        repeat: Number.isFinite(repeat) ? repeat : 0,
        durationSeconds,
        timescale: Number.isFinite(timescale) && timescale > 0 ? timescale : 1,
        segDuration: Number.isFinite(segDuration) ? segDuration : 0,
        currentTime,
      });

      for (let i = 0; i < count; i++) {
        segmentUrls.push(
          resolveTemplateUrl(mediaTemplate, baseUrl, {
            repId,
            number: currentNumber,
            time: currentTime,
          })
        );
        currentNumber += 1;
        currentTime += segDuration;
      }
    }
  } else {
    const fixedDur = Number.parseInt(
      segTemplate.getAttribute("duration") || "0",
      10
    );
    if (fixedDur > 0 && durationSeconds && timescale > 0) {
      const segSec = fixedDur / timescale;
      const totalSegs = Math.ceil(durationSeconds / segSec);
      for (let i = 0; i < totalSegs; i++) {
        segmentUrls.push(
          resolveTemplateUrl(mediaTemplate, baseUrl, {
            repId,
            number: startNumber + i,
            time: i * fixedDur,
          })
        );
      }
    }
  }

  if (segmentUrls.length === 0) return null;

  return {
    mimeCodec,
    initUrl,
    segmentUrls,
    durationSeconds,
  };
}

function resolveSupportedMimeCodec(
  mediaSourceCtor: typeof MediaSource,
  primaryMimeCodec: string
): string | null {
  const candidates = [primaryMimeCodec];
  if (/codecs="flac"/i.test(primaryMimeCodec)) {
    candidates.push(primaryMimeCodec.replace(/codecs="flac"/i, 'codecs="fLaC"'));
  }
  for (const candidate of candidates) {
    try {
      if (mediaSourceCtor.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore invalid codec probe
    }
  }
  return null;
}

export async function attachDashStream(options: {
  audio: HTMLAudioElement;
  mpdUrl: string;
  adminPassword?: string;
  segmentProxyBaseUrl?: string;
  onUnsupportedOrError: (reason: string) => void;
}): Promise<DashPlaybackController | null> {
  const {
    audio,
    mpdUrl,
    adminPassword,
    segmentProxyBaseUrl,
    onUnsupportedOrError,
  } = options;
  const abortController = new AbortController();

  const MediaSourceCtor: typeof MediaSource | undefined =
    typeof window !== "undefined"
      ? (
          window as Window & {
            ManagedMediaSource?: typeof MediaSource;
          }
        ).ManagedMediaSource ??
        (typeof MediaSource !== "undefined" ? MediaSource : undefined)
      : undefined;

  if (!MediaSourceCtor) {
    onUnsupportedOrError("MediaSource is unavailable in this browser.");
    return null;
  }

  let objectUrl: string | null = null;
  let disposed = false;
  const relayBase =
    segmentProxyBaseUrl || (adminPassword ? "/api/admin/dash-segment" : null);
  // Tidal DASH segment tokens are IP/Origin-bound to the server region (sin1) and return 403 to direct browser fetch.
  let useSegmentRelay = Boolean(relayBase);

  const fetchViaSegmentRelay = async (
    segmentUrl: string,
    label: string
  ): Promise<ArrayBuffer> => {
    if (!relayBase) {
      throw new Error(`${label} blocked and no segment relay configured`);
    }
    const proxyUrl = `${relayBase}?url=${encodeURIComponent(segmentUrl)}`;
    const headers: Record<string, string> = {};
    if (adminPassword) {
      headers["x-admin-password"] = adminPassword;
    }
    const res = await fetch(proxyUrl, {
      cache: "default",
      headers,
      signal: abortController.signal,
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as {
        message?: string;
      } | null;
      throw new Error(
        errBody?.message || `${label} relay HTTP ${res.status}`
      );
    }
    return res.arrayBuffer();
  };

  const fetchSegmentBuffer = async (
    segmentUrl: string,
    label: string
  ): Promise<ArrayBuffer> => {
    if (useSegmentRelay && relayBase) {
      return fetchViaSegmentRelay(segmentUrl, label);
    }

    try {
      const directRes = await fetch(segmentUrl, {
        signal: abortController.signal,
      });
      if (!directRes.ok) {
        throw new Error(`${label} HTTP ${directRes.status}`);
      }
      return await directRes.arrayBuffer();
    } catch (err) {
      if (abortController.signal.aborted || disposed) {
        throw err;
      }
      if (relayBase) {
        useSegmentRelay = true;
        return fetchViaSegmentRelay(segmentUrl, label);
      }
      throw err;
    }
  };

  const cleanup = () => {
    disposed = true;
    abortController.abort();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  };

  try {
    const mpdRes = await fetch(mpdUrl, {
      cache: "no-store",
      signal: abortController.signal,
    });
    if (!mpdRes.ok) {
      throw new Error(`MPD request failed (${mpdRes.status})`);
    }

    const xmlText = await mpdRes.text();
    const parsed = parseDashMpd(xmlText);
    if (!parsed) {
      throw new Error("Could not parse DASH MPD manifest.");
    }

    const supportedMimeCodec = resolveSupportedMimeCodec(
      MediaSourceCtor,
      parsed.mimeCodec
    );
    if (!supportedMimeCodec) {
      onUnsupportedOrError(
        `Browser MSE does not support ${parsed.mimeCodec}.`
      );
      return null;
    }

    if ("disableRemotePlayback" in audio) {
      (
        audio as HTMLAudioElement & { disableRemotePlayback: boolean }
      ).disableRemotePlayback = true;
    }

    const mediaSource = new MediaSourceCtor();
    objectUrl = URL.createObjectURL(mediaSource);
    audio.src = objectUrl;

    const waitForUpdateEnd = (sb: SourceBuffer) =>
      new Promise<void>((resolve, reject) => {
        if (!sb.updating) {
          resolve();
          return;
        }
        const onEnd = () => {
          sb.removeEventListener("updateend", onEnd);
          sb.removeEventListener("error", onErr);
          resolve();
        };
        const onErr = () => {
          sb.removeEventListener("updateend", onEnd);
          sb.removeEventListener("error", onErr);
          reject(new Error("SourceBuffer append failed"));
        };
        sb.addEventListener("updateend", onEnd);
        sb.addEventListener("error", onErr);
      });

    const appendWithQuotaEviction = async (
      sb: SourceBuffer,
      chunk: ArrayBuffer
    ) => {
      try {
        sb.appendBuffer(chunk);
        await waitForUpdateEnd(sb);
      } catch (err) {
        const isQuota =
          err instanceof DOMException && err.name === "QuotaExceededError";
        if (!isQuota || disposed) {
          throw err;
        }
        const evictEnd = Math.max(0, audio.currentTime - 20);
        if (evictEnd > 1 && !sb.updating) {
          sb.remove(0, evictEnd);
          await waitForUpdateEnd(sb);
        }
        if (disposed) return;
        sb.appendBuffer(chunk);
        await waitForUpdateEnd(sb);
      }
    };

    mediaSource.addEventListener(
      "sourceopen",
      async () => {
        if (disposed) return;
        try {
          const sb = mediaSource.addSourceBuffer(supportedMimeCodec);

          const initBuf = await fetchSegmentBuffer(
            parsed.initUrl,
            "Init segment"
          );
          if (disposed) return;
          await appendWithQuotaEviction(sb, initBuf);

          if (
            !disposed &&
            parsed.durationSeconds &&
            Number.isFinite(parsed.durationSeconds) &&
            !sb.updating &&
            mediaSource.readyState === "open"
          ) {
            try {
              mediaSource.duration = parsed.durationSeconds;
            } catch {
              // Init segment moov duration is already applied
            }
          }

          for (let i = 0; i < parsed.segmentUrls.length; i++) {
            if (disposed) return;

            // Keep buffer ~35s ahead of playback cursor without overloading memory
            while (!disposed && sb.buffered.length > 0) {
              const bufferedEnd = sb.buffered.end(sb.buffered.length - 1);
              if (bufferedEnd - audio.currentTime < 35) {
                break;
              }
              await new Promise((r) => setTimeout(r, 400));
            }

            if (disposed) return;
            const segBuf = await fetchSegmentBuffer(
              parsed.segmentUrls[i],
              `Segment ${i + 1}`
            );
            if (disposed) return;
            await appendWithQuotaEviction(sb, segBuf);
          }

          if (!disposed && !sb.updating && mediaSource.readyState === "open") {
            mediaSource.endOfStream();
          }
        } catch (err) {
          if (!disposed && !abortController.signal.aborted) {
            onUnsupportedOrError(
              err instanceof Error ? err.message : "DASH segment playback failed"
            );
          }
        }
      },
      { once: true }
    );

    return { cleanup };
  } catch (err) {
    cleanup();
    if (!abortController.signal.aborted) {
      onUnsupportedOrError(
        err instanceof Error ? err.message : "Failed to initialize DASH playback"
      );
    }
    return null;
  }
}
