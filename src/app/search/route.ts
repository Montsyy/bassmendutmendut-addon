import { NextRequest } from "next/server";
import {
  CACHE_CONTROL,
  handleRouteError,
  headResponse,
  jsonResponse,
  optionsResponse,
} from "@/lib/http";
import {
  getArtistTopTracks,
  NormalizedArtist,
  NormalizedTrack,
  searchArtists,
  searchTracks,
  searchTracksByIsrc,
  toBitChordSearchTrack,
} from "@/lib/tidal-client";
import { resolveBestTidalTrack } from "@/lib/track-matcher";

export const runtime = "nodejs";

const CJK_REGEX = /[\u3040-\u30FF\u4E00-\u9FFF]/;

function parseDurationSeconds(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const parsed = Number.parseFloat(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.round(parsed);
}

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD() {
  return headResponse({
    cacheControl: CACHE_CONTROL.catalog,
  });
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";
    const titleParam = sp.get("title")?.trim() || undefined;
    const artist = sp.get("artist")?.trim() || undefined;
    const isrc = sp.get("isrc")?.trim() || undefined;
    const album = sp.get("album")?.trim() || undefined;
    const duration = parseDurationSeconds(sp.get("duration"));

    if (!q && !titleParam && !isrc) {
      return jsonResponse(
        { tracks: [] },
        { status: 200, cacheControl: CACHE_CONTROL.catalog }
      );
    }

    const effectiveTitle = titleParam ?? q;
    const limitParam = sp.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 25;
    const searchLimit = Number.isFinite(parsedLimit)
      ? Math.min(50, Math.max(10, parsedLimit))
      : 25;

    const hasCjk =
      CJK_REGEX.test(q) ||
      CJK_REGEX.test(effectiveTitle) ||
      (artist ? CJK_REGEX.test(artist) : false);
    const preferCountry = hasCjk ? "JP" : undefined;

    const result = await resolveBestTidalTrack<NormalizedTrack, NormalizedArtist>(
      {
        title: effectiveTitle,
        artist,
        duration,
        isrc,
        album,
      },
      {
        lookupByIsrc: (targetIsrc, signal) =>
          searchTracksByIsrc({
            isrc: targetIsrc,
            limit: 10,
            preferCountry,
            signal,
          }),
        searchTracks: (query, signal) =>
          searchTracks({
            query,
            limit: searchLimit,
            preferCountry,
            signal,
          }),
        searchArtists: (query, signal) =>
          searchArtists({
            query,
            limit: 5,
            preferCountry,
            signal,
          }),
        getArtistTracks: (artistId, signal) =>
          getArtistTopTracks({
            artistId,
            limit: 50,
            preferCountry,
            signal,
          }),
      }
    );

    console.info(
      JSON.stringify({
        event: "bitchord_search_resolve",
        matchedTier: result.matchedTier,
        score: result.score,
        latencyMs: result.latencyMs,
        candidateCount: result.candidateCount,
        preferCountry: preferCountry ?? null,
        hasCjk: hasCjk || result.query.hasCjk,
        hasIsrc: Boolean(isrc),
        hasDuration: duration !== undefined,
        matchedTrackId: result.track?.id ?? null,
      })
    );

    return jsonResponse(
      {
        tracks: result.track ? [toBitChordSearchTrack(result.track)] : [],
      },
      {
        status: 200,
        cacheControl: CACHE_CONTROL.catalog,
      }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
