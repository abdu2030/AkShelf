import { NextRequest, NextResponse } from "next/server";
import { metadataService } from "@/lib/metadata";
import { MediaType } from "@/lib/metadata/types";
import { WatchStatusType } from "@/components/ui/status-badge";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

export interface SearchResultItem {
  id: string;
  externalSource: "tmdb" | "anilist";
  externalId: string;
  type: MediaType;
  title: string;
  originalTitle?: string | null;
  overview?: string | null;
  year?: number | null;
  releaseDate?: string | null;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  genres: string[];
  voteAverage?: number | null;
  totalEpisodes?: number | null;
  totalSeasons?: number | null;
  isOnShelf: boolean;
  status?: WatchStatusType | null;
  rating?: number | null;
  season?: number | null;
  episode?: number | null;
  currentEpisode?: number | null;
}

const MAX_QUERY_LENGTH = 200;

/** The answers say what is on the shelf, so no browser or cache may keep them. */
const answer = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: NextRequest) {
  let session;
  try {
    session = await auth();
  } catch {
    return answer({ error: "Search is unavailable" }, 503);
  }
  const userId = session?.user?.id;

  // Only signed-in pages call this route. Left open, it is a free proxy to our TMDB quota.
  if (!userId) {
    return answer({ error: "Unauthorized" }, 401);
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().slice(0, MAX_QUERY_LENGTH) || "";
  const rawType = searchParams.get("type")?.toUpperCase();
  const type: MediaType | "ALL" =
    rawType === "MOVIE" || rawType === "TV" || rawType === "ANIME" ? rawType : "ALL";

  if (q.length < 2) {
    return answer({ onShelf: [], results: [] });
  }

  const queryLower = q.toLowerCase();

  const shelfMatches: SearchResultItem[] = [];
  const shelfLookup = new Map<
    string,
    {
      status: WatchStatusType | null;
      rating: number | null;
      season: number | null;
      episode: number | null;
      currentEpisode: number | null;
    }
  >();

  // 1. If user is authenticated, query real library in PostgreSQL
  if (userId) {
    try {
      const [userTitles, userEpisodes] = await Promise.all([
        prisma.userTitle.findMany({
          where: { userId },
          include: {
            title: {
              include: {
                seasons: {
                  orderBy: { seasonNumber: "asc" },
                  include: {
                    episodes: {
                      orderBy: { episodeNumber: "asc" },
                    },
                  },
                },
              },
            },
          },
        }),
        prisma.userEpisode.findMany({
          where: { userId },
          select: { episodeId: true },
        }),
      ]);

      const watchedEpisodeSet = new Set(userEpisodes.map((ue) => ue.episodeId));

      for (const ut of userTitles) {
        const title = ut.title;
        const key = `${title.externalSource}:${title.externalId}`;
        const isMovie = title.type === "MOVIE";

        let watchedCount = 0;
        let nextUpSeason: number | null = null;
        let nextUpEpisode: number | null = null;

        if (!isMovie) {
          for (const season of title.seasons) {
            for (const ep of season.episodes) {
              if (watchedEpisodeSet.has(ep.id)) {
                watchedCount++;
              } else if (nextUpSeason === null) {
                nextUpSeason = season.seasonNumber;
                nextUpEpisode = ep.episodeNumber;
              }
            }
          }
        }

        shelfLookup.set(key, {
          status: ut.status as WatchStatusType,
          rating: ut.rating,
          season: isMovie ? null : nextUpSeason,
          episode: isMovie ? null : nextUpEpisode,
          currentEpisode: isMovie ? null : watchedCount,
        });

        // Check if title matches query and media type
        if (type !== "ALL" && title.type !== type) continue;

        const matchesTitle = title.title.toLowerCase().includes(queryLower);
        const matchesOverview = title.overview?.toLowerCase().includes(queryLower);
        const matchesGenre = title.genres.some((g) => g.toLowerCase().includes(queryLower));

        if (matchesTitle || matchesOverview || matchesGenre) {
          shelfMatches.push({
            id: `db-${title.id}`,
            externalSource: title.externalSource as "tmdb" | "anilist",
            externalId: title.externalId,
            type: title.type as MediaType,
            title: title.title,
            overview: title.overview,
            year: title.year,
            posterUrl: title.posterUrl,
            backdropUrl: title.backdropUrl,
            genres: title.genres,
            voteAverage: null,
            totalEpisodes: isMovie
              ? null
              : title.seasons.reduce((acc, s) => acc + s.episodeCount, 0) || null,
            totalSeasons: isMovie ? null : title.seasons.length || null,
            isOnShelf: true,
            status: ut.status as WatchStatusType,
            rating: ut.rating,
            season: isMovie ? null : nextUpSeason,
            episode: isMovie ? null : nextUpEpisode,
            currentEpisode: isMovie ? null : watchedCount,
          });
        }
      }
    } catch (dbError) {
      // Without the shelf, titles already tracked would be offered as new ones.
      console.error("[API Search Route] Database query failed:", dbError);
      return answer({ error: "Search is unavailable" }, 503);
    }
  }

  // 2. Fetch external provider results via unified MetadataService
  let externalResults: SearchResultItem[] = [];
  try {
    const rawExternal = await metadataService.search(q, {
      type,
      limit: 20,
    });

    externalResults = rawExternal
      // Deduplicate items that already appear in "ON YOUR SHELF"
      .filter(
        (item) =>
          !shelfMatches.some(
            (shelf) =>
              shelf.externalSource === item.externalSource && shelf.externalId === item.externalId,
          ),
      )
      .map((item) => {
        const key = `${item.externalSource}:${item.externalId}`;
        const shelfMatch = shelfLookup.get(key);
        const isOnShelf = Boolean(shelfMatch);

        return {
          id: item.id,
          externalSource: item.externalSource,
          externalId: item.externalId,
          type: item.type,
          title: item.title,
          originalTitle: item.originalTitle,
          overview: item.overview,
          year: item.year,
          releaseDate: item.releaseDate,
          posterUrl: item.posterUrl,
          backdropUrl: item.backdropUrl,
          genres: item.genres,
          voteAverage: item.voteAverage,
          totalEpisodes: item.totalEpisodes,
          totalSeasons: item.totalSeasons,
          isOnShelf,
          status: shelfMatch?.status || null,
          rating: shelfMatch?.rating || null,
          season: shelfMatch?.season || null,
          episode: shelfMatch?.episode || null,
          currentEpisode: shelfMatch?.currentEpisode || null,
        };
      });
  } catch (error) {
    console.error("[API Search Route] Provider search failed:", error);
  }

  return answer({
    onShelf: shelfMatches,
    results: externalResults,
  });
}
