import { NextRequest } from "next/server";
import { headResponse, jsonResponse, optionsResponse } from "@/lib/http";
import {
  isValidManifestToken,
  privateAddonForbiddenHeadResponse,
  privateAddonForbiddenResponse,
} from "@/lib/manifest-auth";
import { searchArchiveBitChordTracks } from "@/lib/providers/archive";
import { searchNetEaseBitChordTracks } from "@/lib/providers/netease";
import { searchTracks, toBitChordSearchTrack } from "@/lib/tidal-client";
import {
  mergeUnifiedSearchTracks,
  raceWithLatencyBudget,
} from "@/lib/unified-bitchord";

export const runtime = "nodejs";
const SEARCH_LATENCY_BUDGET_MS = 2_800;

export async function OPTIONS() {
  return optionsResponse();
}

export async function HEAD(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenHeadResponse();
  }

  return headResponse({
    cacheControl: "no-store",
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!isValidManifestToken(token)) {
    return privateAddonForbiddenResponse();
  }

  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";

    if (!q) {
      return jsonResponse(
        { tracks: [] },
        { status: 200, cacheControl: "no-store" }
      );
    }

    const title = sp.get("title")?.trim() || undefined;
    const artist = sp.get("artist")?.trim() || undefined;
    const limitParam = sp.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 25;
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(50, Math.max(1, parsedLimit))
      : 25;
    const perSourceLimit = Math.min(25, Math.max(5, Math.ceil(limit / 2)));

    const [tidalResult, neteaseResult, archiveResult] = await Promise.allSettled([
      raceWithLatencyBudget(
        searchTracks({
          query: q,
          limit: perSourceLimit,
          title,
          artist,
        }).then((items) => items.map(toBitChordSearchTrack)),
        SEARCH_LATENCY_BUDGET_MS,
        "Tidal search timed out"
      ),
      raceWithLatencyBudget(
        searchNetEaseBitChordTracks({
          query: q,
          limit: perSourceLimit,
          title,
          artist,
        }),
        SEARCH_LATENCY_BUDGET_MS,
        "NetEase search timed out"
      ),
      raceWithLatencyBudget(
        searchArchiveBitChordTracks({
          query: q,
          limit: perSourceLimit,
        }),
        SEARCH_LATENCY_BUDGET_MS,
        "Archive search timed out"
      ),
    ]);

    const tracks = mergeUnifiedSearchTracks({
      tidal: tidalResult,
      netease: neteaseResult,
      archive: archiveResult,
      limit,
    });

    return jsonResponse(
      {
        tracks,
      },
      {
        status: 200,
        cacheControl: "no-store",
      }
    );
  } catch {
    // Fail-fast: return empty results on high latency/upstream outage so BitChord rotates automatically
    return jsonResponse(
      { tracks: [] },
      { status: 200, cacheControl: "no-store" }
    );
  }
}
