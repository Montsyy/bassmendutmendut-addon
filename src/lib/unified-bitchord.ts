export type UnifiedSource = "tidal" | "netease" | "archive";

export interface ParsedUnifiedTrackId {
  source: UnifiedSource;
  id: string;
}

export function encodeUnifiedTrackId(
  source: UnifiedSource,
  rawId: string
): string {
  const trimmed = rawId.trim();
  if (source === "tidal") {
    return trimmed;
  }
  const prefix = `${source}:`;
  return trimmed.startsWith(prefix) ? trimmed : `${prefix}${trimmed}`;
}

export function parseUnifiedTrackId(rawParam: string): ParsedUnifiedTrackId {
  let decoded = rawParam.trim();
  if (/%3A/i.test(decoded)) {
    try {
      decoded = decodeURIComponent(decoded).trim();
    } catch {
      // Keep raw string when URI decoding fails
    }
  }

  if (decoded.startsWith("netease:")) {
    return { source: "netease", id: decoded.slice("netease:".length).trim() };
  }
  if (decoded.startsWith("archive:")) {
    return { source: "archive", id: decoded.slice("archive:".length).trim() };
  }
  if (decoded.startsWith("tidal:")) {
    return { source: "tidal", id: decoded.slice("tidal:".length).trim() };
  }

  return { source: "tidal", id: decoded };
}

function getQualityPriorityRank(audioQuality?: string): number {
  const normalized = (audioQuality ?? "").trim().toUpperCase();
  if (normalized === "HI_RES_LOSSLESS" || normalized === "HIRES_LOSSLESS") {
    return 0;
  }
  if (normalized === "LOSSLESS") {
    return 1;
  }
  return 2;
}

export function mergeUnifiedSearchTracks<
  T extends { id: string; audioQuality?: string },
>(options: {
  tidal: PromiseSettledResult<T[]>;
  netease: PromiseSettledResult<T[]>;
  archive: PromiseSettledResult<T[]>;
  limit: number;
}): T[] {
  const { tidal, netease, archive, limit } = options;

  if (
    tidal.status === "rejected" &&
    netease.status === "rejected" &&
    archive.status === "rejected"
  ) {
    throw tidal.reason;
  }

  const tidalTracks = tidal.status === "fulfilled" ? tidal.value : [];
  const neteaseTracks =
    netease.status === "fulfilled"
      ? netease.value.map((track) => ({
          ...track,
          id: encodeUnifiedTrackId("netease", track.id),
        }))
      : [];
  const archiveTracks =
    archive.status === "fulfilled"
      ? archive.value.map((track) => ({
          ...track,
          id: encodeUnifiedTrackId("archive", track.id),
        }))
      : [];

  const buckets = [tidalTracks, neteaseTracks, archiveTracks];
  const merged: T[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(
    tidalTracks.length,
    neteaseTracks.length,
    archiveTracks.length
  );

  for (let i = 0; i < maxLen && merged.length < limit; i += 1) {
    for (const bucket of buckets) {
      if (merged.length >= limit) break;
      const item = bucket[i];
      if (!item || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
  }

  // Prioritize Hi-Res Lossless (0) and Lossless (1) ahead of lossy tiers (2)
  return merged
    .map((track, idx) => ({
      track,
      idx,
      rank: getQualityPriorityRank(track.audioQuality),
    }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map((entry) => entry.track);
}

export async function raceWithLatencyBudget<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(timeoutMessage) as Error & {
            status: number;
            code: string;
          };
          err.status = 504;
          err.code = "upstream_timeout";
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
