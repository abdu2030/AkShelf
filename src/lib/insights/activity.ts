import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { MediaType } from "@/lib/metadata/types";
import { watchDayOf } from "@/lib/releases/release-day";
import { clockIn, offsetsOf } from "@/lib/utils/time-zone";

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

/**
 * Everything that the owner watched, by day. The database adds it up, because sending every episode
 * of a big shelf takes several times as long.
 *
 * - A film counts once if it is marked as watched or has a watch date, and again for every rewatch.
 * - An episode counts once if it is ticked. A rewatch of a series counts its ticked episodes again,
 *   except for those that came out later.
 * - 0 minutes means that the catalogue does not know.
 * - A date at exactly midnight UTC is a day without a time, see `watchDayOf`.
 */
const readViewings = (userId: string, offsets: ReturnType<typeof offsetsOf>) => prisma.$queryRaw<
  Viewings[]
>`
  WITH known AS (
    SELECT id, NULLIF(runtime, 0) AS runtime, type = 'MOVIE' OR is_film IS TRUE AS is_film
    FROM titles
  ),
  ticked AS (
    SELECT t.id AS title_id, ue.watched_at, e.air_date,
      COALESCE(NULLIF(e.runtime, 0), t.runtime) AS runtime
    FROM user_episodes ue
    JOIN episodes e ON e.id = ue.episode_id
    JOIN seasons s ON s.id = e.season_id
    JOIN known t ON t.id = s.title_id
    WHERE ue.user_id = ${userId} AND NOT t.is_film
  ),
  rewatched AS (
    SELECT w.title_id, w.watched_at, t.is_film, t.runtime
    FROM watches w JOIN known t ON t.id = w.title_id
    WHERE w.user_id = ${userId} AND w.is_rewatch
  ),
  viewings AS (
    SELECT TRUE AS is_film, FALSE AS is_rewatch, ut.watched_at AS at, t.runtime
    FROM user_titles ut JOIN known t ON t.id = ut.title_id
    WHERE ut.user_id = ${userId} AND t.is_film
      AND (ut.status = 'WATCHED' OR ut.watched_at IS NOT NULL)
    UNION ALL
    SELECT FALSE, FALSE, watched_at, runtime FROM ticked
    UNION ALL
    SELECT TRUE, TRUE, watched_at, runtime FROM rewatched WHERE is_film
    UNION ALL
    SELECT FALSE, TRUE, r.watched_at, e.runtime
    FROM rewatched r JOIN ticked e ON e.title_id = r.title_id
    WHERE NOT r.is_film AND (
      e.air_date IS NULL OR r.watched_at IS NULL
      OR e.air_date <= to_char(r.watched_at, 'YYYY-MM-DD')
    )
  )
  SELECT is_film AS "isFilm", is_rewatch AS "isRewatch",
    to_char(
      CASE WHEN at = date_trunc('day', at) THEN at
      ELSE at + make_interval(secs => (${offsets.map(({ offset }) => offset)}::float8[])[
        greatest(1, width_bucket(
          extract(epoch FROM at)::float8, ${offsets.map(({ since }) => since)}::float8[]
        ))
      ]) END,
      'YYYY-MM-DD'
    ) AS day,
    count(*)::int AS count,
    COALESCE(sum(runtime), 0)::int AS minutes,
    (count(*) - count(runtime))::int AS "withoutLength"
  FROM viewings
  GROUP BY 1, 2, 3`;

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

/** What the owner watched on which day. Fails if it cannot be read: zeros would be wrong. */
export async function readActivity(userId: string, now = new Date()): Promise<Activity> {
  const [timeZone, viewings, unticked] = await withDbRetry(
    async () => {
      const owner = await prisma.user.findUnique({
        where: { id: userId },
        select: { timeZone: true },
      });
      const zone = owner?.timeZone ?? null;
      return Promise.all([
        zone,
        readViewings(userId, offsetsOf(zone ?? "UTC", now)),
        readUntickedSeries(userId),
      ]);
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
