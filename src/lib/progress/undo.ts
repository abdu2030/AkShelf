import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { ProgressChange, UndoProgressInput } from "@/lib/validation/tracking";
import { WITHOUT_EXTRAS } from "./extras";

/** Ticks episodes. Those that are ticked already keep their date. */
export async function tickEpisodes(
  tx: Prisma.TransactionClient,
  userId: string,
  episodeIds: string[],
  watchedAt: Date,
): Promise<void> {
  await tx.userEpisode.createMany({
    data: episodeIds.map((episodeId) => ({ userId, episodeId, watchedAt })),
    skipDuplicates: true,
  });
}

/** Unticks episodes. Returns those that were ticked, with the dates that an undo brings back. */
export async function untickEpisodes(
  tx: Prisma.TransactionClient,
  userId: string,
  episodeIds: string[],
): Promise<ProgressChange["unticked"]> {
  const unticked = await tx.userEpisode.findMany({
    where: { userId, episodeId: { in: episodeIds } },
    select: { episodeId: true, watchedAt: true },
  });
  await tx.userEpisode.deleteMany({
    where: { userId, episodeId: { in: unticked.map(({ episodeId }) => episodeId) } },
  });
  return unticked;
}

/**
 * Takes a change back: which episodes were ticked, their dates, and the status and dates of the
 * title. What was changed since then, such as on another device, stays. Doing it twice is the
 * same as doing it once, so a request whose answer got lost can be sent again.
 */
export async function undoProgress(
  userId: string,
  { titleExternalSource, titleExternalId, change }: UndoProgressInput,
): Promise<void> {
  const { changedAt, unticked, before, after } = change;

  await withDbRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const title = await tx.title.findUnique({
          where: {
            externalSource_externalId: {
              externalSource: titleExternalSource,
              externalId: titleExternalId,
            },
          },
          select: { id: true },
        });
        if (!title) return;
        const titleId = title.id;

        // Only the episodes that the change ticked have exactly its time.
        const removed = await tx.userEpisode.deleteMany({
          where: { userId, watchedAt: changedAt, episode: { season: { titleId } } },
        });

        const episodes = await tx.episode.findMany({
          where: { id: { in: unticked.map(({ episodeId }) => episodeId) }, season: { titleId } },
          select: { id: true },
        });
        const known = new Set(episodes.map(({ id }) => id));
        const added = await tx.userEpisode.createMany({
          data: unticked
            .filter(({ episodeId }) => known.has(episodeId))
            .map(({ episodeId, watchedAt }) => ({ userId, episodeId, watchedAt })),
          skipDuplicates: true,
        });

        // Finds the entry only as the change left it.
        const where = { userId, titleId, ...after };
        let entries = { count: 0 };
        if (!before) {
          // The change put the title on the shelf. It stays there if it has been given anything.
          entries = await tx.userTitle.deleteMany({
            where: { ...where, ...WITHOUT_EXTRAS, rating: null },
          });
        }
        if (entries.count === 0) {
          entries = await tx.userTitle.updateMany({
            where,
            data: before ?? { status: "PLAN_TO_WATCH", startedAt: null, watchedAt: null },
          });
        }

        if (removed.count + added.count + entries.count > 0) {
          await tx.watchHistory.create({ data: { userId, titleId, action: "PROGRESS_UNDONE" } });
        }
      }),
    { label: "undoProgress" },
  );
}
