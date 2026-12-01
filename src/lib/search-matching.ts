/**
 * Helpers for normalizing, cleaning, and ranking music search queries
 * (especially bilingual Japanese/English YouTube Music titles vs Tidal catalog).
 */

export interface TitleExtraction {
  raw: string;
  primary: string;
  secondary?: string;
  candidates: string[];
  featArtists: string[];
}

export interface ArtistExtraction {
  raw: string;
  primary: string;
  tokens: string[];
}

export interface SearchMatchContext {
  title?: TitleExtraction;
  artist?: ArtistExtraction;
  durationSec?: number;
}

export interface RankableTrack {
  id: string;
  title: string;
  artist: string;
  artists: string[];
  duration: number | null;
  audioQuality?: string | { tier?: string } | null;
  mediaMetadata?: { tags?: string[] } | null;
  audioModes?: string[];
  isFlac?: boolean;
}

export const DISQUALIFIED_TRACK_SCORE = -10_000;

const VARIANT_KEYWORDS = [
  "live",
  "remix",
  "instrumental",
  "karaoke",
  "acapella",
  "a cappella",
  "radio edit",
  "sped up",
  "slowed",
  "off vocal",
  "tv size",
  "short ver",
  "cover",
  "piano ver",
  "acoustic",
];

const NOISE_BRACKET_RE =
  /[\(\[\{【『](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|mv)|music\s*video|lyric\s*video|lyrics?|mv|audio|full\s*ver\.?|hd|4k)[\)\]\}】』]/gi;

const FEAT_PAREN_RE =
  /[\(\[\{]\s*(?:feat\.?|ft\.?|featuring|with|prod\.?\s*by)\s*([^\)\]\}]+)[\)\]\}]/gi;

const FEAT_TRAILING_RE = /\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i;

const NON_ASCII_RE = /[^\x00-\x7F]/;
const LATIN_START_RE = /^[A-Za-z]/;
const ASCII_ONLY_RE = /^[\x20-\x7E]+$/;
const SYMBOL_CHARS_RE = /[^\p{L}\p{N}\s]/gu;

/** Normalize Unicode width (NFKC) and collapse whitespace for API queries. */
export function normalizeQueryText(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

/** Normalize text for fuzzy/exact comparison (lowercase, punctuation to space). */
export function normalizeMatchText(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(SYMBOL_CHARS_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function splitArtistList(raw: string): string[] {
  return raw
    .split(/\s*(?:,|&|\/|×|feat\.?|ft\.?|with)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Split bilingual titles such as:
 * - "ロールプレイングライフ -Role-Playing Life"
 * - "影響力∞アイドル-Idol with Limitless Influence"
 * - "Title A / Title B"
 * - "夜に駆ける (Into The Night)"
 * while avoiding splitting hyphenated English titles like "Biri-Biri".
 */
function splitBilingualTitle(title: string): {
  primary: string;
  secondary?: string;
} {
  // 1. Spaced slash or dash: "A / B", "A - B", "A – B", "A — B"
  const spacedMatch = title.match(/^(.+?)\s+(?:\/|-|–|—)\s+(.+)$/);
  if (spacedMatch) {
    return {
      primary: spacedMatch[1].trim(),
      secondary: spacedMatch[2].trim(),
    };
  }

  // 2. Unspaced or left-spaced dash between non-ASCII (e.g. Japanese) and Latin:
  //    e.g. "ロールプレイングライフ -Role-Playing Life" or "影響力∞アイドル-Idol with Limitless Influence"
  const dashIdx = title.search(/\s*[-–—]/);
  if (dashIdx > 0) {
    const left = title.slice(0, dashIdx).trim();
    const right = title
      .slice(dashIdx)
      .replace(/^\s*[-–—]\s*/, "")
      .trim();
    if (left && right && NON_ASCII_RE.test(left) && LATIN_START_RE.test(right)) {
      return { primary: left, secondary: right };
    }
  }

  // 3. Trailing parenthetical ASCII subtitle on a non-ASCII title:
  //    e.g. "アイドル (Idol)" or "夜に駆ける (Into The Night)"
  const parenMatch = title.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch) {
    const left = parenMatch[1].trim();
    const inner = parenMatch[2].trim();
    const innerLower = inner.toLowerCase();
    const isVariant = VARIANT_KEYWORDS.some((kw) => innerLower.includes(kw));
    if (
      left &&
      inner &&
      NON_ASCII_RE.test(left) &&
      ASCII_ONLY_RE.test(inner) &&
      !isVariant
    ) {
      return { primary: left, secondary: inner };
    }
  }

  return { primary: title };
}

/** Extract clean primary/secondary title candidates and featured artists from a raw title. */
export function extractTitleCandidates(rawTitle: string): TitleExtraction {
  const normalized = normalizeQueryText(rawTitle);
  const featArtists: string[] = [];

  let cleaned = normalized.replace(NOISE_BRACKET_RE, " ");
  cleaned = cleaned.replace(FEAT_PAREN_RE, (_full, inner: string) => {
    featArtists.push(...splitArtistList(inner));
    return " ";
  });

  const trailingFeat = cleaned.match(FEAT_TRAILING_RE);
  if (trailingFeat) {
    featArtists.push(...splitArtistList(trailingFeat[1]));
    cleaned = cleaned.slice(0, trailingFeat.index).trim();
  }

  cleaned = cleaned.replace(/\s+/g, " ").trim();
  const { primary, secondary } = splitBilingualTitle(cleaned);

  const symbolStrippedPrimary = primary
    .replace(SYMBOL_CHARS_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  const candidates = dedupeStrings([
    primary,
    ...(secondary ? [secondary] : []),
    ...(symbolStrippedPrimary && symbolStrippedPrimary !== primary
      ? [symbolStrippedPrimary]
      : []),
    ...(cleaned !== primary ? [cleaned] : []),
    normalized,
  ]);

  return {
    raw: normalized,
    primary: primary || normalized,
    ...(secondary ? { secondary } : {}),
    candidates,
    featArtists: dedupeStrings(featArtists),
  };
}

/** Extract primary artist and affiliated/collaborator tokens (e.g. "MARUMOCHI from HoneyWorks"). */
export function extractArtistCandidates(rawArtist: string): ArtistExtraction {
  const normalized = normalizeQueryText(rawArtist);
  let working = normalized;
  const extraTokens: string[] = [];

  // Extract "(CV: ...)" or "(CV. ...)"
  working = working.replace(
    /\(\s*cv\.?\s*:?\s*([^)]+)\)/gi,
    (_full, inner: string) => {
      extraTokens.push(...splitArtistList(inner));
      return " ";
    }
  );

  // Split "X from Y" (e.g. "MARUMOCHI from HoneyWorks")
  const fromMatch = working.match(/^(.+?)\s+from\s+(.+)$/i);
  if (fromMatch) {
    extraTokens.push(fromMatch[1].trim(), fromMatch[2].trim());
    working = fromMatch[1].trim();
  }

  const splitPrimary = splitArtistList(working);
  const primary = splitPrimary[0] || normalized;
  const tokens = dedupeStrings([
    primary,
    ...splitPrimary,
    ...extraTokens,
    normalized,
  ]);

  return {
    raw: normalized,
    primary,
    tokens,
  };
}

/**
 * Build ordered, deduplicated search queries from most specific to fallback.
 */
export function buildSearchQueries(options: {
  query: string;
  title?: string;
  artist?: string;
}): string[] {
  const rawQuery = normalizeQueryText(options.query);
  const queries: string[] = [rawQuery];

  const titleInfo = options.title
    ? extractTitleCandidates(options.title)
    : undefined;
  const artistInfo = options.artist
    ? extractArtistCandidates(options.artist)
    : undefined;

  if (titleInfo && artistInfo) {
    queries.push(`${titleInfo.primary} ${artistInfo.primary}`);
    queries.push(titleInfo.primary);
    if (titleInfo.secondary) {
      queries.push(`${titleInfo.secondary} ${artistInfo.primary}`);
    }
    const symbolClean = titleInfo.primary
      .replace(SYMBOL_CHARS_RE, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (symbolClean && symbolClean !== titleInfo.primary) {
      queries.push(`${symbolClean} ${artistInfo.primary}`);
    }
  } else if (titleInfo) {
    queries.push(...titleInfo.candidates);
  } else if (rawQuery) {
    // Plain query fallback (e.g. /api/search?q=... without separate title/artist)
    const qInfo = extractTitleCandidates(rawQuery);
    queries.push(...qInfo.candidates);
  }

  return dedupeStrings(queries);
}

function extractRawQualityString(
  audioQuality: RankableTrack["audioQuality"]
): string {
  if (typeof audioQuality === "string") {
    return audioQuality.trim().toUpperCase();
  }
  if (audioQuality && typeof audioQuality.tier === "string") {
    return audioQuality.tier.trim().toUpperCase();
  }
  return "";
}

function hasExplicitQualityMetadata(track: RankableTrack): boolean {
  return (
    track.audioQuality !== undefined ||
    track.mediaMetadata !== undefined ||
    track.isFlac !== undefined ||
    (Array.isArray(track.audioModes) && track.audioModes.length > 0)
  );
}

/** Returns 2 for Hi-Res FLAC, 1 for 16-bit Lossless FLAC, 0 for non-FLAC/unknown. */
export function getFlacTierPriority(
  track: Pick<
    RankableTrack,
    "audioQuality" | "mediaMetadata" | "audioModes" | "isFlac"
  >
): 0 | 1 | 2 {
  if (track.isFlac === false) return 0;

  const modes = Array.isArray(track.audioModes)
    ? track.audioModes.map((m) => m.trim().toUpperCase()).filter(Boolean)
    : [];
  if (modes.includes("DOLBY_ATMOS") && !modes.includes("STEREO")) {
    return 0;
  }

  const rawTags = Array.isArray(track.mediaMetadata?.tags)
    ? track.mediaMetadata.tags
    : null;
  const tags = rawTags
    ? rawTags.map((t) => t.trim().toUpperCase()).filter(Boolean)
    : [];

  if (tags.includes("HIRES_LOSSLESS") || tags.includes("HI_RES_LOSSLESS")) {
    return 2;
  }
  if (tags.includes("LOSSLESS")) {
    return 1;
  }
  if (rawTags !== null && tags.length > 0) {
    return 0;
  }

  const rawQuality = extractRawQualityString(track.audioQuality);
  if (
    rawQuality === "HI_RES_LOSSLESS" ||
    rawQuality === "HIRES_LOSSLESS" ||
    rawQuality === "HI_RES"
  ) {
    return 2;
  }
  if (rawQuality === "LOSSLESS") {
    return 1;
  }

  if (track.isFlac === true && rawQuality === "" && rawTags === null) {
    return 1;
  }

  return 0;
}

/** Returns true iff the track advertises LOSSLESS or HIRES_LOSSLESS stereo FLAC capability. */
export function isTrackFlacCapable(
  track: Pick<
    RankableTrack,
    "audioQuality" | "mediaMetadata" | "audioModes" | "isFlac"
  >
): boolean {
  return getFlacTierPriority(track) > 0;
}

/** Score a Tidal track against extracted title, artist, duration, and strict FLAC capability. */
export function scoreTrackForRanking(
  track: RankableTrack,
  context: SearchMatchContext
): number {
  const hasQualityInfo = hasExplicitQualityMetadata(track);
  const flacPriority = hasQualityInfo ? getFlacTierPriority(track) : 0;

  if (hasQualityInfo && flacPriority === 0) {
    return DISQUALIFIED_TRACK_SCORE;
  }

  let score = 0;
  const trackTitleNorm = normalizeMatchText(track.title);
  const trackArtistNorm = normalizeMatchText(track.artist);
  const trackArtistsNorm = track.artists.map(normalizeMatchText);

  if (context.title) {
    let bestTitleScore = 0;
    const candidates = context.title.candidates;

    for (let i = 0; i < candidates.length; i++) {
      const cNorm = normalizeMatchText(candidates[i]);
      if (!cNorm) continue;
      const isPrimary = i === 0;

      if (trackTitleNorm === cNorm) {
        bestTitleScore = Math.max(bestTitleScore, isPrimary ? 120 : 100);
      } else if (trackTitleNorm.startsWith(cNorm)) {
        bestTitleScore = Math.max(bestTitleScore, isPrimary ? 75 : 60);
      } else if (trackTitleNorm.includes(cNorm)) {
        bestTitleScore = Math.max(bestTitleScore, isPrimary ? 40 : 30);
      }
    }

    score += bestTitleScore;

    const rawTitleNorm = normalizeMatchText(context.title.raw);
    for (const kw of VARIANT_KEYWORDS) {
      if (trackTitleNorm.includes(kw) && !rawTitleNorm.includes(kw)) {
        score -= 40;
      }
    }
  }

  const artistTokens = [
    ...(context.artist?.tokens ?? []),
    ...(context.title?.featArtists ?? []),
  ];

  if (artistTokens.length > 0) {
    let bestArtistScore = 0;
    for (let i = 0; i < artistTokens.length; i++) {
      const aNorm = normalizeMatchText(artistTokens[i]);
      if (!aNorm) continue;
      const isMain = i === 0 || artistTokens[i] === context.artist?.raw;

      if (
        trackArtistsNorm.some((a) => a === aNorm) ||
        trackArtistNorm === aNorm
      ) {
        bestArtistScore = Math.max(bestArtistScore, isMain ? 80 : 50);
      } else if (
        trackArtistNorm.includes(aNorm) ||
        trackArtistsNorm.some((a) => a.includes(aNorm))
      ) {
        bestArtistScore = Math.max(bestArtistScore, isMain ? 40 : 25);
      }
    }
    score += bestArtistScore;
  }

  if (
    typeof context.durationSec === "number" &&
    context.durationSec > 0 &&
    typeof track.duration === "number" &&
    track.duration > 0
  ) {
    const diff = Math.abs(track.duration - context.durationSec);
    if (diff <= 3) score += 30;
    else if (diff <= 8) score += 15;
    else if (diff > 30) score -= 20;
  }

  if (flacPriority === 2) score += 15;
  else if (flacPriority === 1) score += 10;

  return score;
}

/**
 * Ranks search candidates against context, disqualifying non-FLAC tracks when
 * strictFlac is enabled (default true for BitChord auto-resolution).
 */
export function rankSearchMatches<T extends RankableTrack>(
  tracks: T[],
  context: SearchMatchContext,
  options?: { strictFlac?: boolean }
): T[] {
  const strictFlac = options?.strictFlac ?? true;
  const eligible = strictFlac
    ? tracks.filter((track) => isTrackFlacCapable(track))
    : tracks;

  return eligible
    .map((track, idx) => ({
      track,
      idx,
      score: scoreTrackForRanking(track, context),
    }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((entry) => entry.track);
}
