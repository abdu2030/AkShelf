import type { MediaType, Release } from "@prisma/client";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { safeLogger } from "@/lib/security/sanitizer";
import { clockIn } from "@/lib/utils/time-zone";
import { dayOf, isAfter, isOut, watchDayOf } from "./release-day";

const DAY_MS = 24 * 60 * 60 * 1000;

interface SeriesInfo {
  id: string;
  externalSource: "tmdb" | "anilist";
  externalId: string;
  title: string;
  type: MediaType;
  posterUrl: string | null;
  backdropUrl: string | null;
}

/** A finished series that goes on. */
export interface NewSeason extends SeriesInfo {
  season: number;
  /** How many episodes are out if the season is new, or null if only more of it came out. */
  episodesOut: number | null;
  /** When the newest one came out, such as "2026-12-31" */
  newestOn: string;
  /** Null if the owner does not know when they finished the series. */
  finishedOn: string | null;
}

export interface NewSeasons {
  today: string;
  items: NewSeason[];
}

type Row = SeriesInfo &
  Pick<Release, "season" | "episode" | "airsOn" | "airsAt"> & {
    watchedAt: Date | null;
    doneAt: Date;
  };

/**
 * The episodes of finished series that are not ticked and may have come out since.
 *
 * "doneAt" is the last time that the owner said they were done with a series. The watch date alone
 * is not enough: it stays the same when a series is finished again, and it can be far in the past
 * for a series that was added later. Nobody wants to hear about the seasons in between.
 */
const readEpisodesSince = (userId: string, lastDay: string) => prisma.$queryRaw<Row[]>`
  SELECT
    t.id, t.external_source AS "externalSource", t.external_id AS "externalId", t.title, t.type,
    t.poster_url AS "posterUrl", t.backdrop_url AS "backdropUrl",
    r.season, r.episode, r.airs_on AS "airsOn", r.airs_at AS "airsAt",
    ut.watched_at AS "watchedAt", done.at AS "doneAt"
  FROM user_titles ut
  JOIN titles t ON t.id = ut.title_id AND t.type <> 'MOVIE'
  CROSS JOIN LATERAL (
    SELECT GREATEST(ut.watched_at, ut.created_at, (
      SELECT MAX(h.occurred_at) FROM watch_history h
      WHERE h.user_id = ut.user_id AND h.title_id = ut.title_id
        AND h.action IN ('STATUS_WATCHED', 'SERIES_WATCHED')
    )) AS at
  ) done
  JOIN releases r ON r.title_id = ut.title_id
    AND r.season > COALESCE(ut.skipped_season, 0)
    AND r.airs_on BETWEEN done.at::date - 1 AND ${lastDay}::date
  WHERE ut.user_id = ${userId} AND ut.status = 'WATCHED'
    AND NOT EXISTS (
      SELECT 1 FROM seasons s
      JOIN episodes e ON e.season_id = s.id
      JOIN user_episodes ue ON ue.episode_id = e.id
      WHERE s.title_id = r.title_id AND s.season_number = r.season
        AND e.episode_number = r.episode AND ue.user_id = ut.user_id
    )
  ORDER BY r.season DESC, r.episode DESC`;

/** Turns episodes, the newest first, into one offer for every series. */
export function toNewSeasons(rows: Row[], timeZone: string, now: Date): NewSeason[] {
  const clock = clockIn(timeZone);
  const isNew = (row: Row) =>
    // Whoever marked the series only today may still be correcting something.
    now.getTime() - row.doneAt.getTime() > DAY_MS &&
    isOut(row, clock, now) &&
    isAfter(row, clock, row.doneAt);

  return [...Map.groupBy(rows.filter(isNew), (row) => row.id).values()]
    .map((episodes) => {
      const [newest] = episodes;
      const { id, externalSource, externalId, title, type, posterUrl, backdropUrl } = newest;
      const isFromStart = episodes.some((e) => e.season === newest.season && e.episode === 1);
      return {
        ...{ id, externalSource, externalId, title, type, posterUrl, backdropUrl },
        season: newest.season,
        episodesOut: isFromStart ? newest.episode : null,
        newestOn: dayOf(newest, clock),
        finishedOn: newest.watchedAt && watchDayOf(newest.watchedAt, clock),
      };
    })
    .sort((a, b) => b.newestOn.localeCompare(a.newestOn) || a.title.localeCompare(b.title));
}

/**
 * The finished series of the owner that have a new season out, the newest first. Null if that cannot
 * be read now: the rest of the page does not need it.
 */
export async function getNewSeasons(userId: string, now = new Date()): Promise<NewSeasons | null> {
  try {
    // The day where the owner is can be one later than in UTC.
    const lastDay = new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10);
    const [owner, rows] = await withDbRetry(
      () =>
        Promise.all([
          prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } }),
          readEpisodesSince(userId, lastDay),
        ]),
      { label: "getNewSeasons" },
    );
    const timeZone = owner?.timeZone ?? "UTC";
    return { today: clockIn(timeZone).day(now), items: toNewSeasons(rows, timeZone, now) };
  } catch (error) {
    safeLogger.warn("[NewSeasons] Could not be read:", error);
    return null;
  }
}
