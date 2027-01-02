import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { safeLogger } from "@/lib/security/sanitizer";
import { refreshReleases } from "./storage";

/** Few enough for an answer within a minute, also if each of them has to wait for AniList. */
const BATCH_SIZE = 5;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Titles that are checked every day: those being watched, and those with a date that is still to
 * come. Once a week is enough for the rest of the watchlist, most of it released long ago, and for
 * finished series, which may get a new season.
 */
function isDue(now: number): Prisma.TitleWhereInput {
  const yesterday = new Date(new Date(now - DAY_MS).toISOString().slice(0, 10));
  return {
    externalSource: { in: ["tmdb", "anilist"] },
    userTitles: {
      some: {
        OR: [
          { status: { in: ["WATCHING", "PLAN_TO_WATCH"] } },
          { status: "WATCHED", title: { type: { not: "MOVIE" } } },
        ],
      },
    },
    OR: [
      { releasesCheckedAt: null },
      { releasesCheckedAt: { lt: new Date(now - 7 * DAY_MS) } },
      {
        // Less than a day, because the scheduler is not punctual
        releasesCheckedAt: { lt: new Date(now - 20 * HOUR_MS) },
        OR: [
          { userTitles: { some: { status: "WATCHING" } } },
          { releases: { some: { airsOn: { gte: yesterday } } } },
        ],
      },
    ],
  };
}

export interface RefreshResult {
  /** How many titles could not be refreshed. They stay due, so the next run tries them again. */
  failed: number;
  /** Where the next batch starts, or null after the last one. */
  next: string | null;
}

/**
 * Refreshes the next few titles that are due. In the order of their ids, and not the oldest first:
 * a run then gets past a title that fails every time.
 */
export async function refreshDueReleases(after: string): Promise<RefreshResult> {
  const titles = await withDbRetry(
    () =>
      prisma.title.findMany({
        where: { id: { gt: after }, ...isDue(Date.now()) },
        orderBy: { id: "asc" },
        take: BATCH_SIZE,
        select: { id: true, externalSource: true, externalId: true, type: true },
      }),
    { label: "refreshDueReleases" },
  );

  const results = await Promise.allSettled(titles.map(refreshReleases));
  let failed = 0;
  results.forEach((result, index) => {
    if (result.status === "fulfilled") return;
    failed++;
    const { externalSource, externalId } = titles[index];
    safeLogger.warn(`[Releases] ${externalSource} ${externalId} failed:`, result.reason);
  });

  return { failed, next: titles.length === BATCH_SIZE ? titles[BATCH_SIZE - 1].id : null };
}
