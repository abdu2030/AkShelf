import type { Activity, UntickedSeries, Viewings } from "./activity";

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

export const yearOf = (day: string) => Number(day.slice(0, 4));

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

/** The numbers of a year, or of all time. A streak ends with the year. */
export function computeStatistics(activity: Activity, year: number | null): Statistics {
  const isIncluded = (day: string | null) =>
    year === null || (day !== null && yearOf(day) === year);
  const viewings = activity.viewings.filter(({ day }) => isIncluded(day));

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
  };
}
