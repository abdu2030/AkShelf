import type { Release } from "@prisma/client";
import type { clockIn } from "@/lib/utils/time-zone";

const DAY_MS = 24 * 60 * 60 * 1000;

type Clock = ReturnType<typeof clockIn>;
type ReleaseDate = Pick<Release, "airsOn" | "airsAt">;

/** On which day it comes out where the owner is. A date without a time is that day everywhere. */
export const dayOf = ({ airsOn, airsAt }: ReleaseDate, clock: Clock) =>
  airsAt ? clock.day(airsAt) : airsOn.toISOString().slice(0, 10);

export const isOut = (release: ReleaseDate, clock: Clock, now: Date) =>
  release.airsAt ? release.airsAt <= now : dayOf(release, clock) <= clock.day(now);

/**
 * The day of a watch date. The fields for dates save a day without a time, as midnight in UTC: it is
 * that day everywhere.
 */
export const watchDayOf = (at: Date, clock: Clock) =>
  at.getTime() % DAY_MS === 0 ? at.toISOString().slice(0, 10) : clock.day(at);

/** Whether it came out later than `at`. On the same day, without a time, nobody knows. */
export const isAfter = (release: ReleaseDate, clock: Clock, at: Date) =>
  release.airsAt ? release.airsAt > at : dayOf(release, clock) > watchDayOf(at, clock);
