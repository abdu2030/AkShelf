import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { LogRewatchInput, RemoveRewatchInput, WatchedTitle } from "@/lib/validation/watches";
import type { Rewatch } from "./watch";

/** From the start of a day at the far east of the world until its end at the far west. */
const DAY_ANYWHERE_MS = (24 + 12) * 60 * 60 * 1000;

const entryOf = (userId: string, { source, id }: WatchedTitle) => ({
  userId,
  title: { externalSource: source, externalId: id },
});

/** The rewatches of a title in the order of their dates. Those without one come last. */
export async function readRewatches(userId: string, title: WatchedTitle): Promise<Rewatch[]> {
  const watches = await withDbRetry(
    () =>
      prisma.watch.findMany({
        where: { isRewatch: true, userTitle: entryOf(userId, title) },
        orderBy: [{ watchedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
        select: { id: true, watchedAt: true, rating: true },
      }),
    { label: "readRewatches" },
  );
  return watches.map(({ id, watchedAt, rating }) => ({
    id,
    day: watchedAt?.toISOString().slice(0, 10) ?? null,
    rating,
  }));
}

export type LogRewatchResult = "logged" | "not-on-shelf" | "not-watched" | "before-first-watch";

/** Adds a rewatch, once for every id. The first watch and the rating of the title stay as they are. */
export async function logRewatch(
  userId: string,
  { rewatchId, day, rating, ...title }: LogRewatchInput,
): Promise<LogRewatchResult> {
  const watchedAt = day === null ? null : new Date(day);

  return withDbRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const entry = await tx.userTitle.findFirst({
          where: entryOf(userId, title),
          select: { id: true, titleId: true, status: true, watchedAt: true },
        });
        if (!entry) return "not-on-shelf";
        if (entry.status !== "WATCHED" && !entry.watchedAt) return "not-watched";
        // The page knows which day it is for the reader, and checks exactly.
        if (
          watchedAt &&
          entry.watchedAt &&
          watchedAt.getTime() + DAY_ANYWHERE_MS <= entry.watchedAt.getTime()
        ) {
          return "before-first-watch";
        }

        const { titleId } = entry;
        const { count } = await tx.watch.createMany({
          data: [{ id: rewatchId, userId, titleId, watchedAt, rating, isRewatch: true }],
          skipDuplicates: true,
        });
        if (count > 0) {
          await tx.userTitle.update({ where: { id: entry.id }, data: { updatedAt: new Date() } });
          await tx.watchHistory.create({ data: { userId, titleId, action: "REWATCH_LOGGED" } });
        }
        return "logged";
      }),
    { label: "logRewatch" },
  );
}

/** Removes a rewatch, but never the first watch. One that is gone already is no error. */
export async function removeRewatch(
  userId: string,
  { rewatchId, ...title }: RemoveRewatchInput,
): Promise<void> {
  await withDbRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const where = { id: rewatchId, isRewatch: true, userTitle: entryOf(userId, title) };
        const rewatch = await tx.watch.findFirst({ where, select: { titleId: true } });
        if (!rewatch) return;
        const { count } = await tx.watch.deleteMany({ where });
        if (count > 0) {
          await tx.watchHistory.create({
            data: { userId, titleId: rewatch.titleId, action: "REWATCH_REMOVED" },
          });
        }
      }),
    { label: "removeRewatch" },
  );
}
