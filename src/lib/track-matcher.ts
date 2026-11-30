export type AudioQualityTier =
  | "LOW"
  | "HIGH"
  | "LOSSLESS"
  | "HI_RES_LOSSLESS"
  | "DOLBY_ATMOS"
  | string;

export interface MatchableTrack {
  id: string;
  title: string;
  artist?: string;
  artists?: string[];
  duration?: number | null;
  isrc?: string | null;
  audioQuality?:
    | { tier?: AudioQualityTier | null }
    | AudioQualityTier
    | null;
}

export interface MatchableArtist {
  id: string;
  name: string;
}

export interface TrackQueryInput {
  title: string;
  artist?: string;
  duration?: number | null;
  isrc?: string | null;
  album?: string | null;
}

export interface NormalizedTrackQuery {
  originalTitle: string;
  originalArtist: string;
  rawCleanTitle: string;
  cjkTitle: string;
  cjkTitleNoSymbols: string;
  latinTitle: string;
  hasCjk: boolean;
  primaryArtist: string;
  secondaryArtists: string[];
  duration: number | null;
  isrc: string | null;
}

export type MatchedTier =
  | "tier0_isrc"
  | "tier1_raw_primary"
  | "tier2_cjk_primary"
  | "tier3_cjk_fallback"
  | "tier4_latin_primary"
  | "tier5_artist_catalog";

export interface TidalSearchCallbacks<
  TTrack extends MatchableTrack = MatchableTrack,
  TArtist extends MatchableArtist = MatchableArtist,
> {
  lookupByIsrc?: (
    isrc: string,
    signal: AbortSignal,
  ) => Promise<TTrack[] | TTrack | null>;
  searchTracks: (query: string, signal: AbortSignal) => Promise<TTrack[]>;
  searchArtists?: (query: string, signal: AbortSignal) => Promise<TArtist[]>;
  getArtistTracks?: (artistId: string, signal: AbortSignal) => Promise<TTrack[]>;
}

export interface ResolveTrackOptions {
  totalBudgetMs?: number;
  perRequestTimeoutMs?: number;
  shortCircuitScore?: number;
  durationToleranceSec?: number;
}

export interface ResolveTrackResult<
  TTrack extends MatchableTrack = MatchableTrack,
> {
  track: TTrack | null;
  score: number;
  matchedTier: MatchedTier | null;
  latencyMs: number;
  candidateCount: number;
  query: NormalizedTrackQuery;
}

const CJK_REGEX = /[\u3040-\u30FF\u4E00-\u9FFF]/;
const LATIN_LETTER_REGEX = /[A-Za-z]/;

const NOISE_PARENS_REGEX =
  /\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|with\b|prod\.?(?:\s+by)?|official(?:\s+(?:music\s+)?(?:video|audio|mv|m\/v|lyric\s*video|visualizer))?|m\/?v|music\s+video|lyrics?|lyric\s+video|audio|visualizer|hd|4k|hq|topic)[^\)\]]*[\)\]]/gi;

const TRAILING_FEAT_REGEX =
  /\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i;

const NEGATIVE_KEYWORDS = [
  "instrumental",
  "off vocal",
  "off-vocal",
  "karaoke",
  "cover",
  "remix",
  "live",
  "piano",
  "music box",
  "musicbox",
  "sped up",
  "sped-up",
];

const QUALITY_RANK: Record<string, number> = {
  HI_RES_LOSSLESS: 5,
  LOSSLESS: 4,
  HIGH: 3,
  LOW: 2,
  DOLBY_ATMOS: 1,
};

function collapseSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function stripSymbols(value: string): string {
  return collapseSpaces(value.replace(/[^\p{L}\p{N}]+/gu, " "));
}

function stripTitleNoise(title: string): string {
  let cleaned = title.normalize("NFKC");
  cleaned = cleaned.replace(NOISE_PARENS_REGEX, " ");
  cleaned = cleaned.replace(TRAILING_FEAT_REGEX, "");
  return collapseSpaces(cleaned);
}

function splitBilingualTitle(cleanTitle: string): {
  cjkTitle: string;
  latinTitle: string;
} {
  if (!CJK_REGEX.test(cleanTitle)) {
    return {
      cjkTitle: "",
      latinTitle: LATIN_LETTER_REGEX.test(cleanTitle) ? cleanTitle : "",
    };
  }

  // 1. Check trailing or leading parenthetical bilingual split:
  //    e.g. "夜に駆ける (Into The Night)" or "Into The Night (夜に駆ける)"
  const trailingParenMatch = cleanTitle.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (trailingParenMatch) {
    const outer = collapseSpaces(trailingParenMatch[1]);
    const inner = collapseSpaces(trailingParenMatch[2]);
    if (CJK_REGEX.test(outer) && !CJK_REGEX.test(inner) && LATIN_LETTER_REGEX.test(inner)) {
      return { cjkTitle: outer, latinTitle: inner };
    }
    if (!CJK_REGEX.test(outer) && LATIN_LETTER_REGEX.test(outer) && CJK_REGEX.test(inner)) {
      return { cjkTitle: inner, latinTitle: outer };
    }
  }

  // 2. Check separator-based split on '-', '/', '|' (with or without spaces)
  //    Choose a boundary where one side has CJK and the other has Latin with no CJK.
  const sepRegex = /\s*[-/|]\s*/g;
  let match: RegExpExecArray | null;
  while ((match = sepRegex.exec(cleanTitle)) !== null) {
    const left = collapseSpaces(cleanTitle.slice(0, match.index));
    const right = collapseSpaces(cleanTitle.slice(match.index + match[0].length));
    if (!left || !right) continue;

    const leftHasCjk = CJK_REGEX.test(left);
    const rightHasCjk = CJK_REGEX.test(right);
    const leftHasLatin = LATIN_LETTER_REGEX.test(left);
    const rightHasLatin = LATIN_LETTER_REGEX.test(right);

    if (leftHasCjk && !rightHasCjk && rightHasLatin) {
      return { cjkTitle: left, latinTitle: right };
    }
    if (!leftHasCjk && leftHasLatin && rightHasCjk) {
      return { cjkTitle: right, latinTitle: left };
    }
  }

  return {
    cjkTitle: cleanTitle,
    latinTitle: "",
  };
}

function splitArtists(artistInput: string): {
  primaryArtist: string;
  secondaryArtists: string[];
} {
  const normalized = collapseSpaces(artistInput.normalize("NFKC"))
    .replace(/\s*-\s*Topic$/i, "")
    .trim();

  if (!normalized) {
    return { primaryArtist: "", secondaryArtists: [] };
  }

  const parts = normalized
    .split(
      /\s+(?:from|feat\.?|ft\.?|featuring|with|x)\s+|\s*[&,\/×、]\s*/i,
    )
    .map((part) => collapseSpaces(part.replace(/^[\(\[]|[\)\]]$/g, "")))
    .filter(Boolean);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(part);
    }
  }

  return {
    primaryArtist: unique[0] ?? "",
    secondaryArtists: unique.slice(1),
  };
}

/**
 * Normalizes a raw track query (Unicode NFKC, YouTube Music noise stripping,
 * bilingual CJK/Latin splitting, and multi-artist splitting).
 */
export function normalizeTrackQuery(input: TrackQueryInput): NormalizedTrackQuery {
  const originalTitle = collapseSpaces((input.title ?? "").normalize("NFKC"));
  const originalArtist = collapseSpaces((input.artist ?? "").normalize("NFKC"));
  const rawCleanTitle = stripTitleNoise(originalTitle);
  const { cjkTitle, latinTitle } = splitBilingualTitle(rawCleanTitle);
  const cjkTitleNoSymbols = cjkTitle ? stripSymbols(cjkTitle) : "";
  const hasCjk = CJK_REGEX.test(originalTitle) || CJK_REGEX.test(originalArtist);
  const { primaryArtist, secondaryArtists } = splitArtists(originalArtist);

  return {
    originalTitle,
    originalArtist,
    rawCleanTitle,
    cjkTitle,
    cjkTitleNoSymbols,
    latinTitle,
    hasCjk,
    primaryArtist,
    secondaryArtists,
    duration:
      typeof input.duration === "number" && Number.isFinite(input.duration) && input.duration > 0
        ? input.duration
        : null,
    isrc: input.isrc ? input.isrc.trim() || null : null,
  };
}

function buildBigrams(value: string): string[] {
  const compact = value.replace(/\s+/g, "");
  if (compact.length <= 1) return compact ? [compact] : [];
  const bigrams: string[] = [];
  for (let i = 0; i < compact.length - 1; i++) {
    bigrams.push(compact.slice(i, i + 2));
  }
  return bigrams;
}

function diceSimilarity(a: string, b: string): number {
  const bigramsA = buildBigrams(a);
  const bigramsB = buildBigrams(b);
  if (bigramsA.length === 0 || bigramsB.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const bg of bigramsA) {
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (const bg of bigramsB) {
    const count = counts.get(bg) ?? 0;
    if (count > 0) {
      intersection++;
      counts.set(bg, count - 1);
    }
  }

  return (2 * intersection) / (bigramsA.length + bigramsB.length);
}

function tokenJaccard(a: string, b: string): number {
  const tokensA = new Set(a.split(/\s+/).filter(Boolean));
  const tokensB = new Set(b.split(/\s+/).filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function computeTextSimilarity(aRaw: string, bRaw: string): number {
  const a = collapseSpaces(aRaw.normalize("NFKC").toLowerCase());
  const b = collapseSpaces(bRaw.normalize("NFKC").toLowerCase());
  if (!a || !b) return 0;
  if (a === b) return 1;

  const aStripped = stripSymbols(a);
  const bStripped = stripSymbols(b);
  if (aStripped && bStripped && aStripped === bStripped) return 0.97;

  const aCompact = aStripped.replace(/\s+/g, "");
  const bCompact = bStripped.replace(/\s+/g, "");
  if (aCompact && bCompact && aCompact === bCompact) return 0.95;

  let containment = 0;
  if (aStripped && bStripped && (aStripped.includes(bStripped) || bStripped.includes(aStripped))) {
    const minLen = Math.min(aStripped.length, bStripped.length);
    const maxLen = Math.max(aStripped.length, bStripped.length);
    const ratio = maxLen > 0 ? minLen / maxLen : 0;
    if (ratio >= 0.4) {
      containment = 0.72 + 0.23 * ratio;
    }
  }

  const jaccard = tokenJaccard(aStripped || a, bStripped || b);
  const dice = diceSimilarity(aStripped || a, bStripped || b);
  return Math.max(containment, jaccard, dice);
}

function containsNegativeKeyword(title: string): boolean {
  const lower = title.normalize("NFKC").toLowerCase();
  return NEGATIVE_KEYWORDS.some((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i");
    return regex.test(lower);
  });
}

function getQualityRank(track: MatchableTrack): number {
  if (!track.audioQuality) return 0;
  const tier =
    typeof track.audioQuality === "string"
      ? track.audioQuality
      : track.audioQuality.tier ?? "";
  return QUALITY_RANK[tier.toUpperCase()] ?? 0;
}

/**
 * Scores a Tidal track candidate (0..100) against a normalized query.
 */
export function scoreTrackCandidate(
  candidate: MatchableTrack,
  query: NormalizedTrackQuery,
): number {
  // 1. Duration match (max +40), >10s diff disqualifies immediately
  let durationScore = 0;
  if (
    query.duration !== null &&
    typeof candidate.duration === "number" &&
    Number.isFinite(candidate.duration) &&
    candidate.duration > 0
  ) {
    const diff = Math.abs(candidate.duration - query.duration);
    if (diff > 10) {
      return 0;
    }
    if (diff <= 2) {
      durationScore = 40;
    } else if (diff <= 5) {
      durationScore = 25;
    }
  }

  // 2. Title match (max +35)
  const titleVariants = [
    query.rawCleanTitle,
    query.cjkTitle,
    query.cjkTitleNoSymbols,
    query.latinTitle,
  ].filter(Boolean);

  const candidateTitleClean = stripTitleNoise(candidate.title ?? "");
  let bestTitleSim = 0;
  for (const variant of titleVariants) {
    bestTitleSim = Math.max(
      bestTitleSim,
      computeTextSimilarity(candidate.title ?? "", variant),
      computeTextSimilarity(candidateTitleClean, variant),
    );
  }
  const titleScore = Math.round(bestTitleSim * 35);

  // 3. Artist match (max +25)
  const candidateArtists = new Set<string>();
  if (candidate.artist) {
    candidateArtists.add(candidate.artist);
    const parsed = splitArtists(candidate.artist);
    if (parsed.primaryArtist) candidateArtists.add(parsed.primaryArtist);
    for (const sec of parsed.secondaryArtists) candidateArtists.add(sec);
  }
  for (const a of candidate.artists ?? []) {
    if (a) candidateArtists.add(a);
  }

  let artistScore = 0;
  if (query.primaryArtist) {
    let bestPrimarySim = 0;
    for (const candArtist of candidateArtists) {
      bestPrimarySim = Math.max(
        bestPrimarySim,
        computeTextSimilarity(candArtist, query.primaryArtist),
      );
    }
    if (bestPrimarySim >= 0.95) {
      artistScore = 25;
    } else if (bestPrimarySim >= 0.6) {
      artistScore = Math.round(bestPrimarySim * 25);
    }
  }

  if (artistScore < 18 && query.secondaryArtists.length > 0) {
    let bestSecondarySim = 0;
    for (const sec of query.secondaryArtists) {
      for (const candArtist of candidateArtists) {
        bestSecondarySim = Math.max(
          bestSecondarySim,
          computeTextSimilarity(candArtist, sec),
        );
      }
    }
    if (bestSecondarySim >= 0.9) {
      artistScore = Math.max(artistScore, 18);
    } else if (bestSecondarySim >= 0.6) {
      artistScore = Math.max(artistScore, Math.round(bestSecondarySim * 18));
    }
  }

  // 4. Negative filter penalty (-50)
  let penalty = 0;
  if (
    !containsNegativeKeyword(query.originalTitle) &&
    containsNegativeKeyword(candidate.title ?? "")
  ) {
    penalty = 50;
  }

  const rawScore = durationScore + titleScore + artistScore - penalty;
  return Math.max(0, Math.min(100, rawScore));
}

function pickBetterCandidate<TTrack extends MatchableTrack>(
  current: { track: TTrack; score: number; tier: MatchedTier } | null,
  challenger: { track: TTrack; score: number; tier: MatchedTier },
): { track: TTrack; score: number; tier: MatchedTier } {
  if (!current) return challenger;
  const diff = challenger.score - current.score;
  if (Math.abs(diff) <= 3) {
    const currentQuality = getQualityRank(current.track);
    const challengerQuality = getQualityRank(challenger.track);
    if (challengerQuality !== currentQuality) {
      return challengerQuality > currentQuality ? challenger : current;
    }
  }
  return challenger.score > current.score ? challenger : current;
}

/**
 * Multi-stage Tidal track resolver with ISRC, bilingual CJK/Latin cascade,
 * artist catalog duration fallback, short-circuiting, and strict timeout budget.
 */
export async function resolveBestTidalTrack<
  TTrack extends MatchableTrack = MatchableTrack,
  TArtist extends MatchableArtist = MatchableArtist,
>(
  input: TrackQueryInput,
  callbacks: TidalSearchCallbacks<TTrack, TArtist>,
  options: ResolveTrackOptions = {},
): Promise<ResolveTrackResult<TTrack>> {
  const startTime = Date.now();
  const totalBudgetMs = options.totalBudgetMs ?? 8000;
  const perRequestTimeoutMs = options.perRequestTimeoutMs ?? 2800;
  const shortCircuitScore = options.shortCircuitScore ?? 80;
  const durationToleranceSec = options.durationToleranceSec ?? 2;
  const deadline = startTime + totalBudgetMs;

  const query = normalizeTrackQuery(input);
  const seenIds = new Set<string>();
  const executedQueries = new Set<string>();

  let best: { track: TTrack; score: number; tier: MatchedTier } | null = null;

  const runWithAbort = async <T>(
    fn: (signal: AbortSignal) => Promise<T>,
  ): Promise<T | null> => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return null;

    const controller = new AbortController();
    const timeoutMs = Math.min(perRequestTimeoutMs, remaining);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fn(controller.signal);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const evaluateCandidates = (
    candidates: TTrack[],
    tier: MatchedTier,
    isIsrcMatch = false,
  ): boolean => {
    for (const candidate of candidates) {
      if (candidate.id) seenIds.add(candidate.id);
      let score = scoreTrackCandidate(candidate, query);

      if (isIsrcMatch) {
        const hasDurationConflict =
          query.duration !== null &&
          typeof candidate.duration === "number" &&
          candidate.duration > 0 &&
          Math.abs(candidate.duration - query.duration) > 10;
        if (!hasDurationConflict) {
          score = Math.max(score, 95);
        }
      }

      if (score > 0) {
        best = pickBetterCandidate(best, { track: candidate, score, tier });
      }
    }
    return best !== null && best.score >= shortCircuitScore;
  };

  const runSearchTier = async (
    searchString: string,
    tier: MatchedTier,
  ): Promise<boolean> => {
    const trimmed = collapseSpaces(searchString);
    if (!trimmed) return false;
    const key = trimmed.toLowerCase();
    if (executedQueries.has(key)) return false;
    executedQueries.add(key);

    const results = await runWithAbort((signal) =>
      callbacks.searchTracks(trimmed, signal),
    );
    if (!results || results.length === 0) return false;
    return evaluateCandidates(results, tier);
  };

  const finalize = (): ResolveTrackResult<TTrack> => ({
    track: best?.track ?? null,
    score: best?.score ?? 0,
    matchedTier: best?.tier ?? null,
    latencyMs: Date.now() - startTime,
    candidateCount: seenIds.size,
    query,
  });

  // Tier 0: ISRC lookup
  if (query.isrc && callbacks.lookupByIsrc) {
    const raw = await runWithAbort((signal) =>
      callbacks.lookupByIsrc!(query.isrc!, signal),
    );
    const list = raw ? (Array.isArray(raw) ? raw : [raw]) : [];
    if (list.length > 0 && evaluateCandidates(list, "tier0_isrc", true)) {
      return finalize();
    }
  }

  // Tier 1: rawCleanTitle + primaryArtist
  if (
    await runSearchTier(
      `${query.rawCleanTitle} ${query.primaryArtist}`,
      "tier1_raw_primary",
    )
  ) {
    return finalize();
  }

  // Tier 2: cjkTitle + primaryArtist
  if (
    query.cjkTitle &&
    (await runSearchTier(
      `${query.cjkTitle} ${query.primaryArtist}`,
      "tier2_cjk_primary",
    ))
  ) {
    return finalize();
  }

  // Tier 3: cjkTitle + secondaryArtists[0], then cjkTitle alone, then cjkTitleNoSymbols
  if (query.cjkTitle) {
    if (
      query.secondaryArtists.length > 0 &&
      (await runSearchTier(
        `${query.cjkTitle} ${query.secondaryArtists[0]}`,
        "tier3_cjk_fallback",
      ))
    ) {
      return finalize();
    }

    if (await runSearchTier(query.cjkTitle, "tier3_cjk_fallback")) {
      return finalize();
    }

    if (
      query.cjkTitleNoSymbols &&
      query.cjkTitleNoSymbols !== query.cjkTitle &&
      (await runSearchTier(query.cjkTitleNoSymbols, "tier3_cjk_fallback"))
    ) {
      return finalize();
    }
  }

  // Tier 4: latinTitle + primaryArtist
  if (
    query.latinTitle &&
    (await runSearchTier(
      `${query.latinTitle} ${query.primaryArtist}`,
      "tier4_latin_primary",
    ))
  ) {
    return finalize();
  }

  // Tier 5: Artist Catalog + Duration Match
  if (
    query.duration !== null &&
    query.primaryArtist &&
    callbacks.searchArtists &&
    callbacks.getArtistTracks &&
    deadline - Date.now() > 0
  ) {
    const artists = await runWithAbort((signal) =>
      callbacks.searchArtists!(query.primaryArtist, signal),
    );
    if (artists && artists.length > 0) {
      const targetArtist =
        artists.find(
          (a) =>
            computeTextSimilarity(a.name, query.primaryArtist) >= 0.9,
        ) ?? artists[0];

      if (targetArtist && deadline - Date.now() > 0) {
        const artistTracks = await runWithAbort((signal) =>
          callbacks.getArtistTracks!(targetArtist.id, signal),
        );
        if (artistTracks && artistTracks.length > 0) {
          const durationMatched = artistTracks.filter(
            (t) =>
              typeof t.duration === "number" &&
              t.duration > 0 &&
              Math.abs(t.duration - query.duration!) <= durationToleranceSec,
          );
          if (durationMatched.length > 0) {
            evaluateCandidates(durationMatched, "tier5_artist_catalog");
          }
        }
      }
    }
  }

  return finalize();
}
