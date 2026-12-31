import { prisma } from "@/lib/db";
import {
  computeSeriesProgress,
  type ProgressSeasonItem,
  type SeriesProgressResult,
} from "./compute";

export * from "./compute";

/**
 * Database query to compute real user progress for a given title (Day 34).
 * Returns null if title or user does not exist.
 */
export async function getTitleProgressFromDb(params: {
  userId: string;
  titleId?: string;
  externalSource: "tmdb" | "anilist";
  externalId: string;
}): Promise<SeriesProgressResult | null> {
  const { userId, titleId, externalSource, externalId } = params;

  try {
    const rawDbId = titleId ? titleId.replace(/^db-/, "") : null;
    let titleRecord = null;

    if (rawDbId) {
      try {
        titleRecord = await prisma.title.findUnique({
          where: { id: rawDbId },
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
        });
      } catch {
        // Fallback to externalSource_externalId
      }
    }

    if (!titleRecord) {
      titleRecord = await prisma.title.findUnique({
        where: {
          externalSource_externalId: {
            externalSource,
            externalId,
          },
        },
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
      });
    }

    if (!titleRecord || titleRecord.seasons.length === 0) {
      return null;
    }

    // Collect all episode IDs for this title
    const allEpisodeIds = titleRecord.seasons.flatMap((s) => s.episodes.map((e) => e.id));

    // Query user episode progress records
    const userEpisodes = await prisma.userEpisode.findMany({
      where: {
        userId,
        episodeId: { in: allEpisodeIds },
      },
      select: {
        episodeId: true,
      },
    });

    const watchedEpisodeIdSet = new Set(userEpisodes.map((ue) => ue.episodeId));

    // Build watchedMap keyed by `${seasonNumber}:${episodeNumber}`
    const watchedMap: Record<string, boolean> = {};

    const progressSeasons: ProgressSeasonItem[] = titleRecord.seasons.map((season) => ({
      seasonNumber: season.seasonNumber,
      name: season.name,
      episodeCount: season.episodeCount,
      episodes: season.episodes.map((ep) => {
        const isWatched = watchedEpisodeIdSet.has(ep.id);
        watchedMap[`${season.seasonNumber}:${ep.episodeNumber}`] = isWatched;
        return {
          episodeNumber: ep.episodeNumber,
          name: ep.name,
          airDate: ep.airDate,
          runtime: ep.runtime,
        };
      }),
    }));

    return computeSeriesProgress(progressSeasons, watchedMap);
  } catch (error) {
    console.error("[ProgressService] Failed to calculate title progress from DB:", error);
    return null;
  }
}
