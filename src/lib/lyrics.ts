export type LyricsProviderOption = "auto" | "lrclib" | "unison" | "lrcred";
export type ResolvedLyricsProvider = "lrclib" | "unison" | "lrcred";

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsResult {
  provider: ResolvedLyricsProvider;
  synced: boolean;
  lines: LyricLine[];
  plainLyrics: string | null;
  attribution?: string | null;
}

const LYRICS_TIMEOUT_MS = 4_000;
const USER_AGENT =
  "bassnyamendutmendut/5.9.0 (https://bassnyamendutmendut.vercel.app)";

export function parseLrc(lrcText: string): LyricLine[] {
  if (!lrcText || typeof lrcText !== "string") return [];
  const lines: LyricLine[] = [];
  const timestampRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of lrcText.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    timestampRegex.lastIndex = 0;

    while ((match = timestampRegex.exec(rawLine)) !== null) {
      const mins = Number.parseInt(match[1], 10);
      const secs = Number.parseInt(match[2], 10);
      const fracStr = match[3] ?? "0";
      const fracMs =
        fracStr.length === 1
          ? Number.parseInt(fracStr, 10) * 100
          : fracStr.length === 2
            ? Number.parseInt(fracStr, 10) * 10
            : Number.parseInt(fracStr.slice(0, 3), 10);
      timestamps.push(mins * 60_000 + secs * 1_000 + fracMs);
    }

    if (timestamps.length === 0) continue;
    const text = rawLine.replace(timestampRegex, "").trim();
    for (const timeMs of timestamps) {
      lines.push({ timeMs, text });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers?: Record<string, string>
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LYRICS_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        ...(headers ?? {}),
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromLrclib(params: {
  title: string;
  artist: string;
  album?: string;
  duration?: number | null;
}): Promise<LyricsResult | null> {
  const getUrl = new URL("https://lrclib.net/api/get");
  getUrl.searchParams.set("track_name", params.title);
  getUrl.searchParams.set("artist_name", params.artist);
  if (params.album) getUrl.searchParams.set("album_name", params.album);
  if (params.duration && Number.isFinite(params.duration) && params.duration > 0) {
    getUrl.searchParams.set("duration", String(Math.round(params.duration)));
  }

  interface LrclibRecord {
    syncedLyrics?: string | null;
    plainLyrics?: string | null;
    instrumental?: boolean;
  }

  let record = await fetchJsonWithTimeout<LrclibRecord>(getUrl.toString());

  if (!record || (!record.syncedLyrics && !record.plainLyrics)) {
    const searchUrl = new URL("https://lrclib.net/api/search");
    searchUrl.searchParams.set("q", `${params.title} ${params.artist}`.trim());
    const list = await fetchJsonWithTimeout<LrclibRecord[]>(
      searchUrl.toString()
    );
    if (Array.isArray(list) && list.length > 0) {
      record =
        list.find((item) => Boolean(item.syncedLyrics)) ??
        list.find((item) => Boolean(item.plainLyrics)) ??
        null;
    }
  }

  if (!record || (!record.syncedLyrics && !record.plainLyrics)) {
    return null;
  }

  const lines = record.syncedLyrics ? parseLrc(record.syncedLyrics) : [];
  return {
    provider: "lrclib",
    synced: lines.length > 0,
    lines,
    plainLyrics: record.plainLyrics?.trim() || null,
    attribution: "LRCLIB",
  };
}

async function fetchFromUnison(params: {
  title: string;
  artist: string;
  duration?: number | null;
}): Promise<LyricsResult | null> {
  const url = new URL("https://unison.boidu.dev/lyrics");
  url.searchParams.set("song", params.title);
  url.searchParams.set("artist", params.artist);
  if (params.duration && Number.isFinite(params.duration) && params.duration > 0) {
    url.searchParams.set("duration", String(Math.round(params.duration)));
  }

  interface UnisonResponse {
    success?: boolean;
    lyrics?: string | Array<{ time?: number; startTimeMs?: number; text?: string }>;
    syncedLyrics?: string;
    plainLyrics?: string;
    submitter?: { displayName?: string };
  }

  const data = await fetchJsonWithTimeout<UnisonResponse>(url.toString());
  if (!data || data.success === false) {
    return null;
  }

  let lines: LyricLine[] = [];
  let plainLyrics: string | null = data.plainLyrics?.trim() || null;

  if (typeof data.syncedLyrics === "string") {
    lines = parseLrc(data.syncedLyrics);
  } else if (typeof data.lyrics === "string") {
    lines = parseLrc(data.lyrics);
    if (lines.length === 0) {
      plainLyrics = data.lyrics.trim();
    }
  } else if (Array.isArray(data.lyrics)) {
    lines = data.lyrics
      .map((item) => ({
        timeMs:
          typeof item.startTimeMs === "number"
            ? item.startTimeMs
            : typeof item.time === "number"
              ? item.time * 1000
              : 0,
        text: (item.text ?? "").trim(),
      }))
      .filter((item) => item.text.length > 0)
      .sort((a, b) => a.timeMs - b.timeMs);
  }

  if (lines.length === 0 && !plainLyrics) {
    return null;
  }

  const submitter = data.submitter?.displayName?.trim();
  return {
    provider: "unison",
    synced: lines.length > 0,
    lines,
    plainLyrics,
    attribution: submitter ? `Unison (${submitter})` : "Unison",
  };
}

async function fetchFromLrcRed(params: {
  title: string;
  artist: string;
  duration?: number | null;
}): Promise<LyricsResult | null> {
  const url = new URL("https://lrc.red/api/lyrics");
  url.searchParams.set("title", params.title);
  url.searchParams.set("artist", params.artist);
  if (params.duration && Number.isFinite(params.duration) && params.duration > 0) {
    url.searchParams.set("duration", String(Math.round(params.duration)));
  }

  interface LrcRedResponse {
    lrc?: string;
    syncedLyrics?: string;
    plainLyrics?: string;
  }

  const data = await fetchJsonWithTimeout<LrcRedResponse>(url.toString());
  if (!data) return null;

  const rawLrc = data.syncedLyrics || data.lrc || "";
  const lines = rawLrc ? parseLrc(rawLrc) : [];
  const plainLyrics = data.plainLyrics?.trim() || null;

  if (lines.length === 0 && !plainLyrics) {
    return null;
  }

  return {
    provider: "lrcred",
    synced: lines.length > 0,
    lines,
    plainLyrics,
    attribution: "LRC.red",
  };
}

export async function fetchSingableLyrics(params: {
  title: string;
  artist: string;
  album?: string;
  duration?: number | null;
  provider?: LyricsProviderOption;
}): Promise<LyricsResult | null> {
  const provider = params.provider ?? "auto";

  if (provider === "lrclib") {
    return fetchFromLrclib(params);
  }
  if (provider === "unison") {
    return fetchFromUnison(params);
  }
  if (provider === "lrcred") {
    return fetchFromLrcRed(params);
  }

  // Auto cascade: LRCLIB -> Unison -> LRC.red
  const fromLrclib = await fetchFromLrclib(params);
  if (fromLrclib && fromLrclib.synced) return fromLrclib;

  const fromUnison = await fetchFromUnison(params);
  if (fromUnison && fromUnison.synced) return fromUnison;

  const fromLrcRed = await fetchFromLrcRed(params);
  if (fromLrcRed && fromLrcRed.synced) return fromLrcRed;

  return fromLrclib ?? fromUnison ?? fromLrcRed ?? null;
}
