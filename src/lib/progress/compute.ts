import { calculateProgressPercentage } from "@/lib/utils/format";

export interface NextUpEpisode {
  seasonNumber: number;
  episodeNumber: number;
  name?: string | null;
  airDate?: string | null;
  runtime?: number | null;
}

export interface SeasonProgressSummary {
  seasonNumber: number;
  name?: string | null;
  totalEpisodes: number;
  watchedEpisodes: number;
  percentage: number;
  isCompleted: boolean;
}

export interface SeriesProgressResult {
  totalEpisodes: number;
  watchedEpisodes: number;
  percentage: number;
  isCompleted: boolean;
  seasonProgress: SeasonProgressSummary[];
  nextUp: NextUpEpisode | null;
  defaultSeasonNumber: number;
  watchedMap: Record<string, boolean>;
}

export interface ProgressSeasonItem {
  seasonNumber: number;
  name?: string | null;
  episodeCount?: number;
  episodeCountKnown?: boolean;
  episodes?: Array<{
    episodeNumber: number;
    name?: string | null;
    airDate?: string | null;
    runtime?: number | null;
    isAired?: boolean;
  }>;
}

/**
 * Pure function to calculate series-level and season-level progress (Day 34):
 * - Formula: Progress = (Watched Episodes / Total Episodes) * 100%
 * - Identifies the exact next unwatched episode ("Continue from next episode")
 *   by scanning seasons and episodes in chronological order.
 * - Determines the default season to open (season of the next unwatched episode).
 */
export function computeSeriesProgress(
  seasons: ProgressSeasonItem[],
  watchedMap: Record<string, boolean>,
): SeriesProgressResult {
  // Sort seasons ascending by seasonNumber
  const sortedSeasons = [...seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);

  let totalEpisodesAcrossSeries = 0;
  let totalWatchedEpisodesAcrossSeries = 0;
  let detectedNextUp: NextUpEpisode | null = null;
  const seasonProgress: SeasonProgressSummary[] = [];

  for (const season of sortedSeasons) {
    const seasonNum = season.seasonNumber;
    const loadedEpisodes = season.episodes || [];
    const episodesByNumber = new Map(
      loadedEpisodes.map((episode) => [episode.episodeNumber, episode]),
    );
    const totalSeasonEpisodes = Math.max(season.episodeCount ?? 0, loadedEpisodes.length);
    // A partially loaded episode list must not hide missing episodes or later seasons.
    const episodes = Array.from({ length: totalSeasonEpisodes }, (_, index) => {
      const number = index + 1;
      return (
        episodesByNumber.get(number) ?? {
          episodeNumber: number,
          name: `Episode ${number}`,
        }
      );
    });

    let seasonWatchedCount = 0;

    // Check each episode in season
    if (episodes.length > 0) {
      // Sort episodes ascending by episodeNumber
      const sortedEpisodes = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);

      for (const ep of sortedEpisodes) {
        const key = `${seasonNum}:${ep.episodeNumber}`;
        const isWatched = Boolean(watchedMap[key]);

        if (isWatched) {
          seasonWatchedCount++;
        } else if (!detectedNextUp && ep.isAired !== false) {
          // First unwatched aired episode across the series is our Next-Up episode!
          detectedNextUp = {
            seasonNumber: seasonNum,
            episodeNumber: ep.episodeNumber,
            name: ep.name ?? `Episode ${ep.episodeNumber}`,
            airDate: ep.airDate ?? null,
            runtime: ep.runtime ?? null,
          };
        }
      }
    } else {
      // If episodes array is not expanded yet, check by episodeCount
      for (let epNum = 1; epNum <= totalSeasonEpisodes; epNum++) {
        const key = `${seasonNum}:${epNum}`;
        const isWatched = Boolean(watchedMap[key]);

        if (isWatched) {
          seasonWatchedCount++;
        } else if (!detectedNextUp) {
          detectedNextUp = {
            seasonNumber: seasonNum,
            episodeNumber: epNum,
            name: `Episode ${epNum}`,
          };
        }
      }
    }

    const seasonPercent = calculateProgressPercentage(seasonWatchedCount, totalSeasonEpisodes);
    const isSeasonCompleted =
      season.episodeCountKnown !== false &&
      totalSeasonEpisodes > 0 &&
      seasonWatchedCount === totalSeasonEpisodes;

    seasonProgress.push({
      seasonNumber: seasonNum,
      name: season.name ?? `Season ${seasonNum}`,
      totalEpisodes: totalSeasonEpisodes,
      watchedEpisodes: seasonWatchedCount,
      percentage: seasonPercent,
      isCompleted: isSeasonCompleted,
    });

    totalEpisodesAcrossSeries += totalSeasonEpisodes;
    totalWatchedEpisodesAcrossSeries += seasonWatchedCount;
  }

  const overallPercentage = calculateProgressPercentage(
    totalWatchedEpisodesAcrossSeries,
    totalEpisodesAcrossSeries,
  );
  const isSeriesCompleted =
    seasonProgress.length > 0 && seasonProgress.every((season) => season.isCompleted);

  // If nextUp exists, default to its season; otherwise default to first season
  const defaultSeasonNumber = detectedNextUp
    ? detectedNextUp.seasonNumber
    : (sortedSeasons[0]?.seasonNumber ?? 1);

  return {
    totalEpisodes: totalEpisodesAcrossSeries,
    watchedEpisodes: totalWatchedEpisodesAcrossSeries,
    percentage: overallPercentage,
    isCompleted: isSeriesCompleted,
    seasonProgress,
    nextUp: detectedNextUp,
    defaultSeasonNumber,
    watchedMap,
  };
}
