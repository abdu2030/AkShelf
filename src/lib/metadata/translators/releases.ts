import { z } from "zod";
import type { AniListSchedule } from "@/lib/anilist";
import type { TmdbMovieDetails, TmdbSeasonDetails, TmdbTvDetails } from "@/lib/tmdb";
import type { NormalizedRelease, TitleUpdate } from "../types";
import { formatFuzzyDate } from "./anilist";

/** A release on a day without a time. None if the day is not known, or only its month or year. */
function onDay(season: number, episode: number, day?: string | null): NormalizedRelease[] {
  const { data: airsOn } = z.iso.date().safeParse(day);
  return airsOn ? [{ season, episode, airsOn, airsAt: null }] : [];
}

const onDayOfFilm = (day?: string | null) => onDay(0, 0, day);

/** One entry for every episode, because the database takes no second one. */
const withoutRepeats = (releases: NormalizedRelease[]) => [
  ...new Map(releases.map((r) => [`${r.season}:${r.episode}`, r])).values(),
];

export const tmdbMovieToReleases = (movie: TmdbMovieDetails) => onDayOfFilm(movie.release_date);

/** The episodes around today that TMDB names with the series. Specials are not part of AkShelf. */
const episodesAroundToday = (tv: TmdbTvDetails) =>
  [tv.next_episode_to_air, tv.last_episode_to_air].flatMap((episode) =>
    episode && episode.season_number > 0 ? [episode] : [],
  );

/** The season that airs, or the last one that did. Both if the next one is announced. */
export const getCurrentTmdbSeasons = (tv: TmdbTvDetails) => [
  ...new Set(episodesAroundToday(tv).map((episode) => episode.season_number)),
];

export const tmdbTvToReleases = (tv: TmdbTvDetails, currentSeasons: TmdbSeasonDetails[]) =>
  withoutRepeats(
    [...currentSeasons.flatMap(({ episodes }) => episodes), ...episodesAroundToday(tv)].flatMap(
      (episode) => onDay(episode.season_number, episode.episode_number, episode.air_date),
    ),
  );

/** The length of the episodes that have one. TMDB says 0 if it does not know it. */
export const tmdbSeasonsToLengths = (seasons: TmdbSeasonDetails[]): TitleUpdate["episodes"] =>
  seasons
    .flatMap(({ episodes }) => episodes)
    .flatMap(({ season_number: season, episode_number: episode, runtime }) =>
      runtime ? [{ season, episode, runtime }] : [],
    );

/** The title page offers a single episode like a film: with one button instead of a list. */
export const isAniListFilm = ({ format, total }: AniListSchedule) =>
  format === "MOVIE" || total === 1;

export function aniListScheduleToReleases(schedule: AniListSchedule): NormalizedRelease[] {
  const firstDay = formatFuzzyDate(schedule.startDate);
  if (schedule.format === "MOVIE") return onDayOfFilm(firstDay);
  if (schedule.episodes.length === 0) {
    // AniList has no airing times of older anime, but their first and their last day.
    const total = schedule.total ?? 1;
    const lastDay = total > 1 ? formatFuzzyDate(schedule.endDate) : null;
    return [...onDay(1, 1, firstDay), ...onDay(1, total, lastDay)];
  }
  return withoutRepeats(
    schedule.episodes.map(({ episode, airingAt }) => {
      const airsAt = new Date(airingAt * 1000);
      return { season: 1, episode, airsOn: airsAt.toISOString().slice(0, 10), airsAt };
    }),
  );
}
