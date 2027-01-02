import { Prisma } from "@prisma/client";
import { offsetsOf } from "@/lib/utils/time-zone";

/**
 * Everything that the owner watched, as a table `viewings` to select from. Each row has the day on
 * which it was where the owner is, as a date, or null if that is not known.
 *
 * - A film counts once if it is marked as watched or has a watch date, and again for every rewatch.
 * - An episode counts once if it is ticked. A rewatch of a series counts its ticked episodes again,
 *   except for those that came out later.
 * - 0 minutes means that the catalogue does not know.
 * - A date at exactly midnight UTC is a day without a time, see `watchDayOf`.
 */
export function withViewings(userId: string, timeZone: string | null, now: Date) {
  const offsets = offsetsOf(timeZone ?? "UTC", now);
  const since = offsets.map((offset) => new Date(offset.since * 1000).toISOString().slice(0, 19));
  return Prisma.sql`
  WITH known AS (
    SELECT id, NULLIF(runtime, 0) AS runtime, type = 'MOVIE' OR is_film IS TRUE AS is_film
    FROM titles
  ),
  ticked AS NOT MATERIALIZED (
    SELECT t.id AS title_id, s.season_number, e.episode_number, ue.watched_at, e.air_date,
      COALESCE(NULLIF(e.runtime, 0), t.runtime) AS runtime
    FROM user_episodes ue
    JOIN episodes e ON e.id = ue.episode_id
    JOIN seasons s ON s.id = e.season_id
    JOIN known t ON t.id = s.title_id
    WHERE ue.user_id = ${userId} AND NOT t.is_film
  ),
  rewatched AS (
    SELECT w.id, w.title_id, w.watched_at, t.is_film, t.runtime
    FROM watches w JOIN known t ON t.id = w.title_id
    WHERE w.user_id = ${userId} AND w.is_rewatch
  ),
  moments AS (
    SELECT TRUE AS is_film, NULL::text AS rewatch_id, t.id AS title_id, NULL::int AS season_number,
      NULL::int AS episode_number, ut.watched_at AS at, t.runtime
    FROM user_titles ut JOIN known t ON t.id = ut.title_id
    WHERE ut.user_id = ${userId} AND t.is_film
      AND (ut.status = 'WATCHED' OR ut.watched_at IS NOT NULL)
    UNION ALL
    SELECT FALSE, NULL, title_id, season_number, episode_number, watched_at, runtime FROM ticked
    UNION ALL
    SELECT TRUE, id, title_id, NULL, NULL, watched_at, runtime FROM rewatched WHERE is_film
    UNION ALL
    SELECT FALSE, r.id, e.title_id, e.season_number, e.episode_number, r.watched_at, e.runtime
    FROM rewatched r JOIN ticked e ON e.title_id = r.title_id
    WHERE NOT r.is_film AND (
      e.air_date IS NULL OR r.watched_at IS NULL
      OR e.air_date <= to_char(r.watched_at, 'YYYY-MM-DD')
    )
  ),
  viewings AS (
    SELECT *, (
      CASE WHEN at = at::date THEN at
      ELSE at + (${offsets.map(({ offset }) => `${offset} seconds`)}::interval[])[
        greatest(1, width_bucket(at, ${since}::timestamp[]))
      ] END
    )::date AS day
    FROM moments
  )`;
}
