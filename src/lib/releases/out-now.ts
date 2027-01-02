import type { MediaType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { safeLogger } from "@/lib/security/sanitizer";
import { clockIn } from "@/lib/utils/time-zone";
import { dayOf, isAfter, isOut } from "./release-day";

const DAY_MS = 24 * 60 * 60 * 1000;
const NEW_FOR_DAYS = 7;

interface Position {
  season: number;
  episode: number;
}

/** A series with episodes that are out and not watched yet. */
export interface OutNowItem {
  id: string;
  externalSource: "tmdb" | "anilist";
  externalId: string;
  title: string;
  type: MediaType;
  posterUrl: string | null;
  /** The episode after the last watched one */
  season: number;
  episode: number;
  /** When it came out, such as "2026-12-31", if the catalogue's dates go back that far */
  airedOn: string | null;
  /** How many are out, with this one. Null if the length of a season is not known. */
  count: number | null;
  /** One of them came out in the last few days. */
  isNew: boolean;
}

export interface OutNow {
  timeZone: string | null;
  today: string;
  items: OutNowItem[];
}

/**
 * Finds the episode after the last watched one, and how many there are up to the newest that is out.
 * An episode that was skipped before the last watched one does not count: it is not new.
 */
export function findUnwatched(
  seasons: { seasonNumber: number; episodeCount: number }[],
  last: Position | null,
  newest: Position,
): (Position & { count: number | null }) | null {
  // Everything before the season of the newest episode is out. Specials have season 0.
  const lengths = new Map(
    seasons
      .filter(({ seasonNumber }) => seasonNumber > 0)
      .map(({ seasonNumber, episodeCount }) => [seasonNumber, episodeCount]),
  );
  const first = last?.season ?? (lengths.size > 0 ? Math.min(...lengths.keys()) : 1);

  const left: (Position & { count: number | null })[] = [];
  for (let season = first; season <= newest.season; season++) {
    const episode = season === last?.season ? last.episode + 1 : 1;
    // Not known if the season is newer than the last visit to the page of the title, and 0 if it was
    // saved while the catalogue was away.
    const length = season === newest.season ? newest.episode : lengths.get(season) || null;
    const count = length && length - episode + 1;
    if (count === null || count > 0) left.push({ season, episode, count });
  }

  const next = left[0];
  // Without its length, nobody knows whether the season of the last watched episode goes on.
  if (!next || (next.count === null && next.season === last?.season)) return null;
  const isCountKnown = left.every(({ count }) => count !== null);
  return {
    season: next.season,
    episode: next.episode,
    count: isCountKnown ? left.reduce((sum, { count }) => sum + count!, 0) : null,
  };
}

/** The last episode that the owner watched of every series that they are watching. */
const readLastWatched = (userId: string) => prisma.$queryRaw<(Position & { titleId: string })[]>`
  SELECT DISTINCT ON (s.title_id)
    s.title_id AS "titleId", s.season_number AS season, e.episode_number AS episode
  FROM user_titles ut
  JOIN seasons s ON s.title_id = ut.title_id AND s.season_number > 0
  JOIN episodes e ON e.season_id = s.id
  JOIN user_episodes ue ON ue.episode_id = e.id AND ue.user_id = ut.user_id
  WHERE ut.user_id = ${userId} AND ut.status = 'WATCHING'
  ORDER BY s.title_id, s.season_number DESC, e.episode_number DESC`;

/**
 * The series that the owner is watching and that have unwatched episodes out, the newest first. Null
 * if that cannot be read now: the rest of the page does not need it.
 */
export async function getOutNow(userId: string, now = new Date()): Promise<OutNow | null> {
  try {
    const [owner, entries, lastWatched] = await withDbRetry(
      () =>
        Promise.all([
          prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } }),
          prisma.userTitle.findMany({
            where: { userId, status: "WATCHING", title: { type: { not: "MOVIE" } } },
            select: {
              watchedAt: true,
              title: {
                select: {
                  id: true,
                  externalSource: true,
                  externalId: true,
                  title: true,
                  type: true,
                  posterUrl: true,
                  seasons: { select: { seasonNumber: true, episodeCount: true } },
                  releases: {
                    // A film has season 0. The day where the owner is can be one later than in UTC.
                    where: { season: { gt: 0 }, airsOn: { lte: new Date(now.getTime() + DAY_MS) } },
                    orderBy: [{ season: "desc" }, { episode: "desc" }],
                  },
                },
              },
            },
          }),
          readLastWatched(userId),
        ]),
      { label: "getOutNow" },
    );

    const timeZone = owner?.timeZone ?? null;
    const clock = clockIn(timeZone ?? "UTC");
    const today = clock.day(now);
    const isNewFrom = clock.day(new Date(now.getTime() - NEW_FOR_DAYS * DAY_MS));
    const lastOf = new Map(lastWatched.map((last) => [last.titleId, last]));

    const found = entries.flatMap(({ watchedAt, title: { seasons, releases, ...title } }) => {
      const out = releases
        .filter((release) => isOut(release, clock, now))
        .map((release) => ({ ...release, day: dayOf(release, clock) }));
      const newest = out[0];
      const last = lastOf.get(title.id) ?? null;
      // Who finished a series without ticking its episodes has seen all that were out then.
      const first = last || !watchedAt ? null : out.findLast((r) => isAfter(r, clock, watchedAt));
      if (!last && watchedAt && !first) return [];
      const seen = first ? { season: first.season, episode: first.episode - 1 } : last;
      const next = newest && findUnwatched(seasons, seen, newest);
      if (!next) return [];
      const item: OutNowItem = {
        ...title,
        externalSource: title.externalSource as OutNowItem["externalSource"],
        ...next,
        airedOn:
          out.find((r) => r.season === next.season && r.episode === next.episode)?.day ?? null,
        isNew: newest.day >= isNewFrom,
      };
      return [{ item, newest: newest.day }];
    });
    found.sort(
      (a, b) => b.newest.localeCompare(a.newest) || a.item.title.localeCompare(b.item.title),
    );
    return { timeZone, today, items: found.map(({ item }) => item) };
  } catch (error) {
    safeLogger.warn("[OutNow] Could not be read:", error);
    return null;
  }
}
