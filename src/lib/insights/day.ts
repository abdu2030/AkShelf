import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { MediaType } from "@/lib/metadata/types";
import { clockIn } from "@/lib/utils/time-zone";
import { withViewings } from "./viewings";

/** A film, or the episodes of one season, that were watched on a day. */
export interface WatchedEntry {
  titleId: string;
  title: string;
  type: MediaType;
  posterUrl: string | null;
  isFilm: boolean;
  /** Each rewatch is an entry of its own */
  rewatchId: string | null;
  season: number | null;
  /** In order. Empty for a film. */
  episodes: number[];
  /** Of what has a known length */
  minutes: number;
  withoutLength: number;
  /** Where the owner is, such as "7:42 PM". Null if only the day is known. */
  time: string | null;
}

export interface WatchedDay {
  timeZone: string | null;
  today: string;
  /** The latest first */
  entries: WatchedEntry[];
}

/** What was watched on a day like "2026-12-31". It is counted the same way as the statistics. */
export async function readDay(userId: string, day: string, now = new Date()): Promise<WatchedDay> {
  const [timeZone, rows] = await withDbRetry(
    async () => {
      const owner = await prisma.user.findUnique({
        where: { id: userId },
        select: { timeZone: true },
      });
      const zone = owner?.timeZone ?? null;
      const entries = await prisma.$queryRaw<
        (Omit<WatchedEntry, "time"> & { lastAt: Date | null })[]
      >`
        ${withViewings(userId, zone, now)}
        SELECT v.title_id AS "titleId", t.title, t.type, t.poster_url AS "posterUrl",
          v.is_film AS "isFilm", v.rewatch_id AS "rewatchId", v.season_number AS season,
          array_remove(array_agg(v.episode_number ORDER BY v.episode_number), NULL) AS episodes,
          COALESCE(sum(v.runtime), 0)::int AS minutes,
          (count(*) - count(v.runtime))::int AS "withoutLength",
          max(v.at) FILTER (WHERE v.at <> v.at::date) AS "lastAt"
        FROM viewings v JOIN titles t ON t.id = v.title_id
        WHERE v.day = ${day}::date
        GROUP BY v.title_id, t.title, t.type, t.poster_url, v.is_film, v.rewatch_id, v.season_number
        ORDER BY "lastAt" DESC NULLS LAST, t.title, v.season_number, v.rewatch_id`;
      return [zone, entries] as const;
    },
    { label: "readDay" },
  );
  const clock = clockIn(timeZone ?? "UTC");
  return {
    timeZone,
    today: clock.day(now),
    entries: rows.map(({ lastAt, ...entry }) => ({ ...entry, time: lastAt && clock.time(lastAt) })),
  };
}
