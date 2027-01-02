import type { MediaType, Release, Title } from "@prisma/client";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { clockIn } from "@/lib/utils/time-zone";
import { monthOf } from "./month";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long something stays in a calendar app after it came out. */
const KEPT_DAYS = 60;

type ReleaseWithTitle = Release & {
  title: Pick<Title, "externalSource" | "externalId" | "title" | "type" | "posterUrl">;
};

/** A film, or the episodes of a season that come out together. */
export interface CalendarEntry {
  id: string;
  href: string;
  title: string;
  type: MediaType;
  posterUrl: string | null;
  season: number;
  /** Both are 0 for a film. */
  firstEpisode: number;
  lastEpisode: number;
  /** Null if the catalogue knows only the day. No time is made up then. */
  airsAt: string | null;
  time: string | null;
}

export interface CalendarDay {
  /** Such as "2026-12-31" */
  day: string;
  entries: CalendarEntry[];
}

export interface Calendar {
  /** Null until the browser has told where the owner is. Days and times are in UTC then. */
  timeZone: string | null;
  today: string;
  /** From the start of this month on */
  days: CalendarDay[];
}

/**
 * Sorts releases into the days of a time zone, from the day `first` on. With a time, that is the day on which
 * the owner's clock shows it. A date without a time is that day everywhere.
 */
export function groupByDay(
  releases: ReleaseWithTitle[],
  timeZone: string,
  first: string,
): CalendarDay[] {
  const clock = clockIn(timeZone);
  const days = new Map<string, CalendarEntry[]>();

  const inOrder = releases.toSorted(
    (a, b) =>
      // What has no time comes first, as in other calendars.
      (a.airsAt?.getTime() ?? 0) - (b.airsAt?.getTime() ?? 0) ||
      a.title.title.localeCompare(b.title.title) ||
      a.titleId.localeCompare(b.titleId) ||
      a.season - b.season ||
      a.episode - b.episode,
  );
  for (const { titleId, season, episode, airsOn, airsAt, title } of inOrder) {
    const day = airsAt ? clock.day(airsAt) : airsOn.toISOString().slice(0, 10);
    if (day < first) continue;

    const entries = days.get(day) ?? [];
    days.set(day, entries);
    const href = `/title/${title.externalSource}:${title.externalId}?type=${title.type}`;
    const at = airsAt?.toISOString() ?? null;
    const previous = entries.at(-1);
    if (
      previous?.href === href &&
      previous.season === season &&
      previous.lastEpisode === episode - 1 &&
      previous.airsAt === at
    ) {
      previous.lastEpisode = episode;
      continue;
    }
    entries.push({
      id: `${titleId}:${season}:${episode}`,
      href,
      title: title.title,
      type: title.type,
      posterUrl: title.posterUrl,
      season,
      firstEpisode: episode,
      lastEpisode: episode,
      airsAt: at,
      time: airsAt && clock.time(airsAt),
    });
  }

  return [...days]
    .map(([day, entries]) => ({ day, entries }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** The releases from a day on, of the titles that the owner is watching or plans to watch. */
const readReleases = (userId: string, first: string) =>
  prisma.release.findMany({
    where: {
      // The day in UTC can be one earlier than where the owner is.
      airsOn: { gte: new Date(Date.parse(first) - DAY_MS) },
      title: {
        userTitles: { some: { userId, status: { in: ["WATCHING", "PLAN_TO_WATCH"] } } },
      },
    },
    include: {
      title: {
        select: {
          externalSource: true,
          externalId: true,
          title: true,
          type: true,
          posterUrl: true,
        },
      },
    },
  });

/** What calendar apps show. They turn the times, which are in UTC, into those of their user. */
export async function getRecentAndComing(userId: string, now: Date): Promise<CalendarDay[]> {
  const first = new Date(now.getTime() - KEPT_DAYS * DAY_MS).toISOString().slice(0, 10);
  const releases = await withDbRetry(() => readReleases(userId, first), {
    label: "getRecentAndComing",
  });
  return groupByDay(releases, "UTC", first);
}

/** What comes out from this month on. */
export async function getCalendar(userId: string, now = new Date()): Promise<Calendar> {
  return withDbRetry(
    async () => {
      const owner = await prisma.user.findUnique({
        where: { id: userId },
        select: { timeZone: true },
      });
      const timeZone = owner?.timeZone ?? null;
      const today = clockIn(timeZone ?? "UTC").day(now);
      const first = `${monthOf(today)}-01`;

      const releases = await readReleases(userId, first);
      return { timeZone, today, days: groupByDay(releases, timeZone ?? "UTC", first) };
    },
    { label: "getCalendar" },
  );
}
