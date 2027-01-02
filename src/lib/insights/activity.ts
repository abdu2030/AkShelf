import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { MediaType } from "@/lib/metadata/types";
import { yearOf } from "@/lib/releases/month";
import { watchDayOf } from "@/lib/releases/release-day";
import { clockIn } from "@/lib/utils/time-zone";
import { nameGenres } from "./genres";
import { withViewings } from "./viewings";

/** The films, or the episodes, that were watched on a day. */
export interface Viewings {
  isFilm: boolean;
  isRewatch: boolean;
  /** Where the owner is, as "2026-12-31". Null if no date is known. */
  day: string | null;
  count: number;
  /** Of those with a known length */
  minutes: number;
  withoutLength: number;
}

/** A series that is marked as watched without a ticked episode. */
export interface UntickedSeries {
  id: string;
  title: string;
  type: MediaType;
  /** When it was watched, if that is known */
  day: string | null;
}

/** What the catalogue and the owner say about a title that was watched or rated. */
export interface ShelfTitle {
  /** By one name each, see `nameGenres` */
  genres: string[];
  /** From 1 to 10 */
  rating: number | null;
  /** Whether something of it was watched, also if nobody knows how many episodes */
  isWatched: boolean;
  /** Those in which it was watched */
  years: number[];
}

export interface Activity {
  /** Where the owner is. Null until the first visit has told. */
  timeZone: string | null;
  today: string;
  viewings: Viewings[];
  untickedSeries: UntickedSeries[];
  titles: ShelfTitle[];
}

/** The database adds up, because sending every episode of a big shelf takes several times as long. */
const readViewings = (userId: string, timeZone: string | null, now: Date) =>
  prisma.$queryRaw<Viewings[]>`
    ${withViewings(userId, timeZone, now)}
    SELECT is_film AS "isFilm", rewatch_id IS NOT NULL AS "isRewatch",
      to_char(day, 'YYYY-MM-DD') AS day,
      count(*)::int AS count,
      COALESCE(sum(runtime), 0)::int AS minutes,
      (count(*) - count(runtime))::int AS "withoutLength"
    FROM viewings
    GROUP BY is_film, rewatch_id IS NOT NULL, viewings.day`;

interface TitleRow extends Omit<UntickedSeries, "day">, Pick<ShelfTitle, "genres" | "rating"> {
  isMarked: boolean;
  watchedAt: Date | null;
  /** Whether it is part of the viewings, and in which years. Null stands for no date. */
  isCounted: boolean;
  years: (number | null)[] | null;
}

/** All titles that were watched or rated, also those that are no longer on the shelf. */
const readTitles = (userId: string, timeZone: string | null, now: Date) =>
  prisma.$queryRaw<TitleRow[]>`
    ${withViewings(userId, timeZone, now)},
    counted AS (
      SELECT title_id, array_agg(year) AS years
      FROM (SELECT DISTINCT title_id, date_part('year', day)::int AS year FROM viewings) AS each
      GROUP BY title_id
    )
    SELECT t.id, t.title, t.type, t.genres, ut.rating, ut.watched_at AS "watchedAt",
      ut.status IS NOT DISTINCT FROM 'WATCHED' AS "isMarked",
      c.title_id IS NOT NULL AS "isCounted", c.years
    FROM (SELECT * FROM user_titles WHERE user_id = ${userId}) ut
    FULL JOIN counted c ON c.title_id = ut.title_id
    JOIN titles t ON t.id = COALESCE(c.title_id, ut.title_id)
    WHERE c.title_id IS NOT NULL OR ut.rating IS NOT NULL OR ut.status = 'WATCHED'
    ORDER BY t.title`;

/** What the owner watched on which day, by the rules in `withViewings`. Fails if it cannot be read: zeros would be wrong. */
export async function readActivity(userId: string, now = new Date()): Promise<Activity> {
  const [timeZone, viewings, rows] = await withDbRetry(
    async () => {
      const owner = await prisma.user.findUnique({
        where: { id: userId },
        select: { timeZone: true },
      });
      const zone = owner?.timeZone ?? null;
      return Promise.all([zone, readViewings(userId, zone, now), readTitles(userId, zone, now)]);
    },
    { label: "readActivity" },
  );
  const clock = clockIn(timeZone ?? "UTC");
  const titles = rows.map((row) => ({
    ...row,
    // Nobody knows how many of its episodes were watched, so it is named and not counted.
    isUnticked: row.isMarked && !row.isCounted,
    day: row.watchedAt && watchDayOf(row.watchedAt, clock),
  }));
  return {
    timeZone,
    today: clock.day(now),
    viewings,
    untickedSeries: titles
      .filter(({ isUnticked }) => isUnticked)
      .map(({ id, title, type, day }) => ({ id, title, type, day })),
    titles: titles.map(({ genres, rating, isCounted, isUnticked, years, day }) => ({
      genres: nameGenres(genres),
      rating,
      isWatched: isCounted || isUnticked,
      years: (years ?? [isUnticked && day ? yearOf(day) : null]).filter((year) => year !== null),
    })),
  };
}
