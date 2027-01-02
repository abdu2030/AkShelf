import { addMonths, monthOf, yearOf } from "@/lib/releases/month";
import type { Activity, ShelfTitle, UntickedSeries, Viewings } from "./activity";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Count {
  count: number;
  /** How many of them were rewatches */
  rewatches: number;
  /** How many of them are not part of the minutes, because nobody knows their length */
  withoutLength: number;
}

export interface Streak {
  days: number;
  from: string;
  to: string;
}

export interface Statistics {
  /** Of everything with a known length */
  minutes: number;
  films: Count;
  episodes: Count;
  /** The days in a row on which something was watched. Null if there is no day. */
  longestStreak: Streak | null;
  /** The one that goes on today, or did until yesterday. Null if there is none, or the year is over. */
  currentStreak: Streak | null;
  /** Films and episodes without a date. They belong to no year, so they only count for all time. */
  undated: number;
  /** Series that are marked as watched without a ticked episode. They count nowhere. */
  untickedSeries: UntickedSeries[];
  genres: GenreCounts;
  ratings: RatingCounts;
}

export interface GenreCounts {
  /** The most frequent first. A title can have several. */
  genres: { name: string; titles: number }[];
  /** How many titles were watched of which a genre is known */
  titles: number;
  /** And of which none is known */
  withoutGenre: number;
}

export interface RatingCounts {
  /** How many titles were rated 1 to 1.9, 2 to 2.9 and so on. The last is 10. */
  counts: number[];
  rated: number;
  /** To one decimal, like on Home. Null if nothing is rated. */
  average: number | null;
}

/** How many films and episodes were watched on the days that have any: "2026-12-31" → [1, 3] */
export type DayCounts = Record<string, [films: number, episodes: number]>;

export function countByDay({ viewings }: Activity): DayCounts {
  const days: DayCounts = {};
  for (const { day, isFilm, count } of viewings) {
    if (day) (days[day] ??= [0, 0])[isFilm ? 0 : 1] += count;
  }
  return days;
}

/** This year and those in which something was watched, the newest first. */
export const yearsOf = ({ today, viewings }: Activity): number[] =>
  [...new Set([today, ...viewings.flatMap(({ day }) => day ?? [])].map(yearOf))].sort(
    (a, b) => b - a,
  );

function countOf(viewings: Viewings[]): Count {
  const count = { count: 0, rewatches: 0, withoutLength: 0 };
  for (const group of viewings) {
    count.count += group.count;
    count.withoutLength += group.withoutLength;
    if (group.isRewatch) count.rewatches += group.count;
  }
  return count;
}

/** Days that follow each other, the oldest first. */
function streaksOf(days: string[]): Streak[] {
  const streaks: Streak[] = [];
  for (const day of [...new Set(days)].sort()) {
    const last = streaks.at(-1);
    if (last && Date.parse(day) - Date.parse(last.to) === DAY_MS) {
      last.to = day;
      last.days += 1;
    } else {
      streaks.push({ days: 1, from: day, to: day });
    }
  }
  return streaks;
}

function countGenres(titles: ShelfTitle[]): GenreCounts {
  const counts = new Map<string, number>();
  let withoutGenre = 0;
  for (const { genres } of titles) {
    if (genres.length === 0) withoutGenre += 1;
    for (const name of genres) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return {
    genres: [...counts]
      .map(([name, count]) => ({ name, titles: count }))
      .sort((a, b) => b.titles - a.titles || a.name.localeCompare(b.name, "en")),
    titles: titles.length - withoutGenre,
    withoutGenre,
  };
}

function countRatings(titles: ShelfTitle[]): RatingCounts {
  const ratings = titles.flatMap(({ rating }) => rating ?? []);
  const counts = Array<number>(10).fill(0);
  for (const rating of ratings) counts[Math.min(Math.max(Math.floor(rating), 1), 10) - 1] += 1;
  const sum = ratings.reduce((total, rating) => total + rating, 0);
  const average = ratings.length ? Math.round((sum / ratings.length) * 10) / 10 : null;
  return { counts, rated: ratings.length, average };
}

export interface Month {
  /** Like "2026-12" */
  month: string;
  films: number;
  episodes: number;
  isToCome: boolean;
}

/** The months of a year, or the last twelve. */
export function countByMonth(days: DayCounts, year: number | null, today: string): Month[] {
  const first = year === null ? addMonths(`${monthOf(today)}-01`, -11) : `${year}-01-01`;
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = monthOf(addMonths(first, index));
    return { month, films: 0, episodes: 0, isToCome: month > monthOf(today) };
  });
  for (const [day, [films, episodes]] of Object.entries(days)) {
    const month = months.find((other) => other.month === monthOf(day));
    if (!month) continue;
    month.films += films;
    month.episodes += episodes;
  }
  return months;
}

/**
 * The numbers of a year, or of all time. A streak ends with the year. All time has the ratings of all
 * titles, and a year has those of the titles that were watched in it.
 */
export function computeStatistics(activity: Activity, year: number | null): Statistics {
  const isIncluded = (day: string | null) =>
    year === null || (day !== null && yearOf(day) === year);
  const viewings = activity.viewings.filter(({ day }) => isIncluded(day));

  const titles = activity.titles.filter(({ years }) => year === null || years.includes(year));

  const streaks = streaksOf(viewings.flatMap(({ day }) => day ?? []));
  const longestStreak = streaks.reduce<Streak | null>(
    (longest, streak) => (longest && longest.days >= streak.days ? longest : streak),
    null,
  );
  const { today } = activity;
  const isOver = year !== null && year !== yearOf(today);
  // A day that is not over yet does not end a streak.
  const currentStreak = streaks.find(
    ({ from, to }) => !isOver && from <= today && Date.parse(today) - Date.parse(to) <= DAY_MS,
  );

  return {
    minutes: viewings.reduce((sum, group) => sum + group.minutes, 0),
    films: countOf(viewings.filter(({ isFilm }) => isFilm)),
    episodes: countOf(viewings.filter(({ isFilm }) => !isFilm)),
    longestStreak,
    currentStreak: currentStreak ?? null,
    undated: viewings.reduce((sum, { day, count }) => sum + (day === null ? count : 0), 0),
    untickedSeries: activity.untickedSeries.filter(({ day }) => isIncluded(day)),
    genres: countGenres(titles.filter(({ isWatched }) => isWatched)),
    ratings: countRatings(titles),
  };
}
