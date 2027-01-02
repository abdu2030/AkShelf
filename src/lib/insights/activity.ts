import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { MediaType } from "@/lib/metadata/types";
import { watchDayOf } from "@/lib/releases/release-day";
import { clockIn } from "@/lib/utils/time-zone";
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

export interface Activity {
  /** Where the owner is. Null until the first visit has told. */
  timeZone: string | null;
  today: string;
  viewings: Viewings[];
  untickedSeries: UntickedSeries[];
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

/** Nobody knows how many of their episodes were watched, so they are named and not counted. */
const readUntickedSeries = (userId: string) =>
  prisma.userTitle.findMany({
    where: {
      userId,
      status: "WATCHED",
      title: {
        type: { not: "MOVIE" },
        // Not `not: true`, which leaves out those of which nobody knows yet
        OR: [{ isFilm: false }, { isFilm: null }],
        seasons: { none: { episodes: { some: { userEpisodes: { some: { userId } } } } } },
      },
    },
    select: { watchedAt: true, title: { select: { id: true, title: true, type: true } } },
    orderBy: { title: { title: "asc" } },
  });

/** What the owner watched on which day, by the rules in `withViewings`. Fails if it cannot be read: zeros would be wrong. */
export async function readActivity(userId: string, now = new Date()): Promise<Activity> {
  const [timeZone, viewings, unticked] = await withDbRetry(
    async () => {
      const owner = await prisma.user.findUnique({
        where: { id: userId },
        select: { timeZone: true },
      });
      const zone = owner?.timeZone ?? null;
      return Promise.all([zone, readViewings(userId, zone, now), readUntickedSeries(userId)]);
    },
    { label: "readActivity" },
  );
  const clock = clockIn(timeZone ?? "UTC");
  return {
    timeZone,
    today: clock.day(now),
    viewings,
    untickedSeries: unticked.map(({ watchedAt, title }) => ({
      ...title,
      day: watchedAt && watchDayOf(watchedAt, clock),
    })),
  };
}
