import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { addDays, yearOf } from "@/lib/releases/month";
import { readActivity, type Activity } from "./activity";
import { FEW } from "./describe";
import { computeStatistics, countByDay, countByMonth, yearsOf, type Month } from "./statistics";
import { withViewings } from "./viewings";

/** What the slides show of a title */
export interface StoryTitle {
  id: string;
  title: string;
  posterUrl: string | null;
}

/** A title and what the owner watched of it in a year */
export interface YearTitle extends StoryTitle {
  isFilm: boolean;
  /** How often a film was watched, or how many episodes. Rewatches count again. */
  viewings: number;
  rating: number | null;
  firstDay: string;
  lastDay: string;
  /** When it was watched for the first and for the last time that year */
  firstAt: Date;
  lastAt: Date;
}

/** One thing that the Year in Review tells. What there is nothing to say about has no slide. */
export type Slide =
  | { kind: "opening"; titles: number; posters: StoryTitle[] }
  | {
      kind: "time";
      minutes: number;
      /** What is missing, because nobody knows how long it is */
      withoutLength: { films: number; episodes: number };
      /** Minutes more than in the year before, or less. Null if they cannot be compared. */
      more: number | null;
    }
  | { kind: "counts"; films: number; episodes: number }
  | {
      /** Every title of a year with only a few, in the order in which they were watched */
      kind: "cast";
      titles: (StoryTitle &
        Pick<YearTitle, "isFilm" | "viewings" | "rating" | "firstDay" | "lastDay">)[];
    }
  | {
      kind: "edges";
      first: StoryTitle & { day: string };
      /** Null while the year goes on, or if it is the same title */
      last: (StoryTitle & { day: string }) | null;
    }
  | {
      kind: "months";
      months: Month[];
      best: Month;
      bestDay: { day: string; films: number; episodes: number };
    }
  | { kind: "series"; series: (StoryTitle & { episodes: number })[] }
  | { kind: "genres"; genres: { name: string; titles: number }[]; titles: number }
  | {
      kind: "ratings";
      best: (StoryTitle & { rating: number })[];
    }
  | { kind: "streak"; days: number; from: string; to: string }
  | {
      kind: "closing";
      titles: number;
      minutes: number;
      films: number;
      episodes: number;
      streak: number;
      genre: string | null;
      series: string | null;
      best: string | null;
      posters: StoryTitle[];
    };

export interface Review {
  year: number;
  /** Whether the year has ended. Before that, everything is "so far". */
  isOver: boolean;
  slides: Slide[];
}

/** As many as the wall of posters has */
const POSTERS = 18;
const SERIES = 5;
const GENRES = 5;
const BEST = 5;
/** With fewer in its best month, a year has no busiest one */
const BUSY = 3;

const only = ({ id, title, posterUrl }: StoryTitle): StoryTitle => ({ id, title, posterUrl });
const sum = ({ films, episodes }: { films: number; episodes: number }) => films + episodes;
/** The first one wins a tie */
const highest = <Item>(items: Item[], of: (item: Item) => number) =>
  items.reduce((best, item) => (of(item) > of(best) ? item : best));

/** The story of a year in which something was watched. */
export function tellYear(activity: Activity, titles: YearTitle[], year: number): Review {
  const isOver = year < yearOf(activity.today);
  // The slides about many titles would show the same few again and again.
  const isQuiet = titles.length <= FEW;
  const { minutes, films, episodes, longestStreak, genres } = computeStatistics(activity, year);
  const before = computeStatistics(activity, year - 1);
  const isComparable =
    isOver &&
    before.minutes > 0 &&
    [films, episodes, before.films, before.episodes].every((count) => count.withoutLength === 0);

  const byRating = titles
    .filter((title) => title.rating !== null)
    .sort((a, b) => b.rating! - a.rating! || b.viewings - a.viewings)
    .map((title) => ({ ...only(title), rating: title.rating! }));
  const series = titles
    .filter(({ isFilm }) => !isFilm)
    .sort((a, b) => b.viewings - a.viewings)
    .map((title) => ({ ...only(title), episodes: title.viewings }));
  // By day first, because a date without a time is saved as midnight somewhere else
  const inOrder = [...titles].sort(
    (a, b) => a.firstDay.localeCompare(b.firstDay) || Number(a.firstAt) - Number(b.firstAt),
  );
  const [first] = inOrder;
  const [last] = [...titles].sort(
    (a, b) => b.lastDay.localeCompare(a.lastDay) || Number(b.lastAt) - Number(a.lastAt),
  );

  const days = Object.entries(countByDay(activity))
    .map(([day, [films, episodes]]) => ({ day, films, episodes }))
    .filter(({ day }) => yearOf(day) === year)
    .sort((a, b) => a.day.localeCompare(b.day));
  const months = countByMonth(countByDay(activity), year, activity.today);
  const [topGenre] = genres.genres.filter((genre) => genre.titles > 1);
  const isComparison = titles.length > 1;
  const streak = longestStreak?.days ?? 0;

  // The best ones first, so that a wall with few places has those
  const posters = [
    ...new Map(
      [...byRating, ...series, ...titles].map((title) => [title.id, only(title)]),
    ).values(),
  ]
    .filter(({ posterUrl }) => posterUrl)
    .slice(0, POSTERS);

  const slides: (Slide | false | null)[] = [
    { kind: "opening", titles: titles.length, posters },
    minutes > 0 && {
      kind: "time",
      minutes,
      withoutLength: { films: films.withoutLength, episodes: episodes.withoutLength },
      more: isComparable ? minutes - before.minutes : null,
    },
    { kind: "counts", films: films.count, episodes: episodes.count },
    isQuiet && {
      kind: "cast",
      titles: inOrder.map(({ isFilm, viewings, rating, firstDay, lastDay, ...title }) => ({
        ...only(title),
        ...{ isFilm, viewings, rating, firstDay, lastDay },
      })),
    },
    !isQuiet && {
      kind: "edges",
      first: { ...only(first), day: first.firstDay },
      last: isOver && last.id !== first.id ? { ...only(last), day: last.lastDay } : null,
    },
    months.filter((month) => sum(month) > 0).length > 1 &&
      sum(highest(months, sum)) >= BUSY && {
        kind: "months",
        months,
        best: highest(months, sum),
        bestDay: highest(days, sum),
      },
    !isQuiet && series[0]?.episodes > 1 && { kind: "series", series: series.slice(0, SERIES) },
    !isQuiet &&
      topGenre && {
        kind: "genres",
        genres: genres.genres.slice(0, GENRES),
        titles: genres.titles,
      },
    isComparison && byRating.length > 0 && { kind: "ratings", best: byRating.slice(0, BEST) },
    streak > 1 && { kind: "streak", ...longestStreak! },
    {
      kind: "closing",
      titles: titles.length,
      minutes,
      films: films.count,
      episodes: episodes.count,
      streak,
      genre: topGenre?.name ?? null,
      series: (isComparison && series[0]?.title) || null,
      best: (isComparison && byRating[0]?.title) || null,
      posters,
    },
  ];
  return { year, isOver, slides: slides.filter((slide) => !!slide) };
}

const readTitlesOf = (userId: string, timeZone: string | null, year: number, now: Date) =>
  prisma.$queryRaw<YearTitle[]>`
    ${withViewings(userId, timeZone, now)}
    SELECT t.id, t.title, t.poster_url AS "posterUrl", ut.rating, bool_or(v.is_film) AS "isFilm",
      count(*)::int AS viewings,
      to_char(min(v.day), 'YYYY-MM-DD') AS "firstDay", to_char(max(v.day), 'YYYY-MM-DD') AS "lastDay",
      min(v.at) AS "firstAt", max(v.at) AS "lastAt"
    FROM viewings v
    JOIN titles t ON t.id = v.title_id
    LEFT JOIN user_titles ut ON ut.title_id = t.id AND ut.user_id = ${userId}
    WHERE v.day BETWEEN ${`${year}-01-01`}::date AND ${addDays(`${year + 1}-01-01`, -1)}::date
    GROUP BY t.id, ut.rating
    ORDER BY t.title, t.id`;

/** Null if nothing was watched in that year. */
export async function readReview(
  userId: string,
  year: number,
  now = new Date(),
): Promise<Review | null> {
  const activity = await readActivity(userId, now);
  if (!yearsOf(activity).includes(year)) return null;
  const titles = await withDbRetry(() => readTitlesOf(userId, activity.timeZone, year, now), {
    label: "readReview",
  });
  return titles.length > 0 ? tellYear(activity, titles, year) : null;
}
