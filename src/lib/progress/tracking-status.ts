import type { Prisma, WatchStatus } from "@prisma/client";
import { answerInTime } from "@/lib/metadata/outage";
import { metadataService } from "@/lib/metadata/service";
import type { ExternalSource, MediaType, NormalizedSeason } from "@/lib/metadata/types";
import type { EntryState } from "@/lib/validation/tracking";
import { keepOldDate } from "@/lib/watches/watch";
import { computeSeriesProgress } from "./service";

export async function loadCompletionSeasons(
  source: ExternalSource,
  id: string,
  type?: MediaType,
): Promise<NormalizedSeason[] | null> {
  try {
    // Recording progress must still work during a provider outage. Unknown
    // season totals cannot establish that a whole series is complete.
    const seasons = metadataService.getTitleSeasons(source, id, type);
    return (await answerInTime(source, seasons)) ?? null;
  } catch {
    return null;
  }
}

/** The status and dates of a shelf entry, as an undo brings them back. */
export const entryStateOf = (entry: EntryState | null): EntryState | null =>
  entry && { status: entry.status, startedAt: entry.startedAt, watchedAt: entry.watchedAt };

/** Who goes on with a series wants to hear about its new seasons again, also if they skipped one. */
export const wantsNewSeasons = (status: WatchStatus) =>
  status === "WATCHING" ? { skippedSeason: null } : {};

/** Reconcile the parent status after writing this user's episode progress at `now`. */
export async function reconcileEpisodeStatus(
  tx: Prisma.TransactionClient,
  userId: string,
  titleId: string,
  watched: boolean,
  seasons: NormalizedSeason[] | null,
  now: Date,
) {
  const previous = await tx.userTitle.findUnique({
    where: { userId_titleId: { userId, titleId } },
  });
  const progress = await tx.userEpisode.findMany({
    where: { userId, episode: { season: { titleId } } },
    select: {
      episode: { select: { episodeNumber: true, season: { select: { seasonNumber: true } } } },
    },
  });
  const watchedMap = Object.fromEntries(
    progress.map(({ episode }) => [
      `${episode.season.seasonNumber}:${episode.episodeNumber}`,
      true,
    ]),
  );
  const completed = computeSeriesProgress(
    seasons?.filter((season) => season.seasonNumber > 0) ?? [],
    watchedMap,
  ).isCompleted;
  const status = watched
    ? previous?.status === "WATCHED" || completed
      ? "WATCHED"
      : "WATCHING"
    : progress.length > 0
      ? "WATCHING"
      : "PLAN_TO_WATCH";
  const after: EntryState = {
    status,
    startedAt: previous ? previous.startedAt : watched ? now : null,
    watchedAt:
      status === "WATCHED"
        ? (previous?.watchedAt ?? now)
        : keepOldDate(previous?.watchedAt, null, now),
  };
  await tx.userTitle.upsert({
    where: { userId_titleId: { userId, titleId } },
    update: { status, watchedAt: after.watchedAt, ...wantsNewSeasons(status) },
    create: { userId, titleId, ...after },
  });
  return {
    before: entryStateOf(previous),
    after,
    status,
    previousStatus: previous?.status ?? null,
    statusTransitioned: previous?.status !== status,
  };
}
