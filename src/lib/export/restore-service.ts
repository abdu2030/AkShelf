import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { ExportDataJson, RestorePreview, RestoreSummary } from "./types";

// Written in batches: one query per record would take minutes for a large library, and hosts cut
// off requests long before that.
const RESTORE_TRANSACTION = { maxWait: 10_000, timeout: 120_000 };
/** Rows per query. PostgreSQL accepts 65,535 values in one, and the widest row has 10. */
const BATCH_SIZE = 1000;

type TitleRef = { externalSource: string; externalId: string };
type Dated = string | null | undefined;

const titleKey = (ref: TitleRef) => JSON.stringify([ref.externalSource, ref.externalId]);
const toDate = (value: Dated) => (value ? new Date(value) : null);

function batches<T>(rows: T[]): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    result.push(rows.slice(start, start + BATCH_SIZE));
  }
  return result;
}

/** Runs one query per batch, in order: a transaction has a single connection. */
async function inBatches<T, R>(rows: T[], query: (batch: T[]) => Promise<R[]>): Promise<R[]> {
  const found: R[] = [];
  for (const batch of batches(rows)) found.push(...(await query(batch)));
  return found;
}

/** Keeps the last of several rows with the same key, as saving them one by one would. */
function uniqueBy<T>(rows: T[], key: (row: T) => string): T[] {
  return [...new Map(rows.map((row) => [key(row), row])).values()];
}

/**
 * The rows that are not recorded yet. Equal rows are separate events, so they are counted: of three
 * in the backup and two that are recorded, one is missing.
 */
function missingFrom<K, T extends K>(rows: T[], recorded: K[], key: (row: K) => string): T[] {
  const left = new Map<string, number>();
  for (const row of recorded) left.set(key(row), (left.get(key(row)) ?? 0) + 1);
  return rows.filter((row) => {
    const count = left.get(key(row)) ?? 0;
    if (count > 0) left.set(key(row), count - 1);
    return count === 0;
  });
}

/** What a backup holds, and how many of its titles are on the shelf already. */
export async function previewBackup(userId: string, data: ExportDataJson): Promise<RestorePreview> {
  const shelf = await prisma.userTitle.findMany({
    where: { userId },
    select: { note: true, title: { select: { externalSource: true, externalId: true } } },
  });
  const notes = new Map(shelf.map(({ note, title }) => [titleKey(title), note]));
  const titles = uniqueBy(data.titles, titleKey);

  return {
    exportedAt: data.exportedAt,
    titles: titles.length,
    episodes: data.episodes.length,
    history: data.history.length,
    extras:
      data.schemaVersion === 1
        ? null
        : {
            notes: titles.filter((title) => title.note).length,
            tags: data.tags.length,
            rewatches: titles.reduce((sum, title) => sum + title.rewatches.length, 0),
          },
    titlesOnShelf: titles.filter((title) => notes.has(titleKey(title))).length,
    notesReplaced: titles.filter((title) => {
      const note = notes.get(titleKey(title));
      return title.note && note && title.note !== note;
    }).length,
  };
}

/**
 * Brings the shelf back to what the backup holds. Titles in the backup get the status, rating,
 * dates and note they had. Everything else stays: nothing is deleted, also not a note, a tag or a
 * rewatch that a title did not have in the backup. Restoring the same backup again changes nothing.
 * Either all of it is saved or, when this throws, none of it.
 */
export async function restoreBackup(userId: string, data: ExportDataJson): Promise<RestoreSummary> {
  return prisma.$transaction(async (tx) => {
    // Someone who loses the connection and tries again must not add the same history twice.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`akshelf-restore:${userId}`}))`;

    // 1. Titles. Known ones keep their details, which are newer than those in the backup.
    const shelfTitles = uniqueBy(data.titles, titleKey);
    const described = [...data.titles, ...data.otherTitles];
    for (const batch of batches(described)) {
      await tx.title.createMany({
        data: batch.map((title) => ({
          externalSource: title.externalSource,
          externalId: title.externalId,
          title: title.title,
          type: title.type,
          year: title.year ?? null,
          overview: title.overview ?? null,
          posterUrl: title.posterUrl ?? null,
          backdropUrl: title.backdropUrl ?? null,
          genres: title.genres,
          runtime: title.runtime ?? null,
          isFilm: title.isFilm ?? null,
        })),
        skipDuplicates: true,
      });
    }
    const mentioned = [...described, ...data.episodes, ...data.history];
    const titleIds = new Map(
      (
        await inBatches([...new Set(mentioned.map((ref) => ref.externalId))], (externalIds) =>
          tx.title.findMany({
            where: { externalId: { in: externalIds } },
            select: { id: true, externalSource: true, externalId: true },
          }),
        )
      ).map((title) => [titleKey(title), title.id]),
    );

    // 2. Shelf entries
    const shelf = new Map(
      (await tx.userTitle.findMany({ where: { userId } })).map((entry) => [entry.titleId, entry]),
    );
    const changedEntries = shelfTitles.flatMap((title) => {
      const titleId = titleIds.get(titleKey(title))!;
      const current = shelf.get(titleId);
      const entry = {
        userId,
        titleId,
        status: title.status,
        rating: title.rating ?? null,
        note: title.note ?? null,
        startedAt: toDate(title.startedAt),
        watchedAt: toDate(title.watchedAt),
        createdAt: toDate(title.createdAt) ?? current?.createdAt ?? new Date(),
        updatedAt: toDate(title.updatedAt) ?? current?.updatedAt ?? new Date(),
      };
      const isSame =
        current !== undefined &&
        current.status === entry.status &&
        current.rating === entry.rating &&
        (entry.note === null || current.note === entry.note) &&
        current.startedAt?.getTime() === entry.startedAt?.getTime() &&
        current.watchedAt?.getTime() === entry.watchedAt?.getTime() &&
        current.createdAt.getTime() === entry.createdAt.getTime() &&
        current.updatedAt.getTime() === entry.updatedAt.getTime();
      return isSame ? [] : [entry];
    });
    // Changed in place, because the note, tags and rewatches of a title go when its entry is
    // deleted. In SQL, because Prisma would need a query for each entry.
    for (const batch of batches(changedEntries)) {
      const rows = batch.map(
        (entry) => Prisma.sql`(${randomUUID()}, ${userId}, ${entry.titleId}, ${entry.status},
          ${entry.rating}, ${entry.note}, ${entry.startedAt}, ${entry.watchedAt},
          ${entry.createdAt}, ${entry.updatedAt})`,
      );
      await tx.$executeRaw`
        INSERT INTO "user_titles" ("id", "user_id", "title_id", "status", "rating", "note",
          "started_at", "watched_at", "created_at", "updated_at")
        VALUES ${Prisma.join(rows)}
        ON CONFLICT ("user_id", "title_id") DO UPDATE SET
          "status" = EXCLUDED."status", "rating" = EXCLUDED."rating",
          "note" = COALESCE(EXCLUDED."note", "user_titles"."note"),
          "started_at" = EXCLUDED."started_at", "watched_at" = EXCLUDED."watched_at",
          "created_at" = EXCLUDED."created_at", "updated_at" = EXCLUDED."updated_at"`;
    }

    // 3. Tags and rewatches. In SQL, because the database decides which names are the same tag. One
    // that exists keeps its spelling, and its colour unless the backup has another.
    const changedTags = new Set<string>();
    const tagRows = [
      ...data.tags,
      ...shelfTitles.flatMap((title) =>
        title.tags.map((name) => ({ name, color: null, createdAt: undefined })),
      ),
    ];
    for (const batch of batches(uniqueBy(tagRows.toReversed(), (tag) => tag.name))) {
      const rows = batch.map(
        ({ name, color, createdAt }) =>
          Prisma.sql`(${randomUUID()}, ${name}, ${color}, ${toDate(createdAt) ?? new Date()}::timestamp(3))`,
      );
      const saved = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "tags" ("id", "user_id", "name", "color", "created_at")
        SELECT DISTINCT ON (lower("name")) "id", ${userId}, "name", "color", "created_at"
        FROM (VALUES ${Prisma.join(rows)}) AS "saved" ("id", "name", "color", "created_at")
        ORDER BY lower("name"), "color" NULLS LAST
        ON CONFLICT ("user_id", lower("name")) DO UPDATE SET "color" = EXCLUDED."color"
        WHERE EXCLUDED."color" IS NOT NULL AND "tags"."color" IS DISTINCT FROM EXCLUDED."color"
        RETURNING "id"`;
      for (const { id } of saved) changedTags.add(id);
    }
    const tagLinks = shelfTitles.flatMap((title) =>
      title.tags.map((name) => ({ titleId: titleIds.get(titleKey(title))!, name })),
    );
    for (const batch of batches(tagLinks)) {
      const rows = batch.map(({ titleId, name }) => Prisma.sql`(${titleId}, ${name})`);
      const added = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "title_tags" ("user_id", "title_id", "tag_id")
        SELECT DISTINCT "tags"."user_id", "saved"."title_id", "tags"."id"
        FROM (VALUES ${Prisma.join(rows)}) AS "saved" ("title_id", "name")
        JOIN "tags" ON lower("tags"."name") = lower("saved"."name")
        WHERE "tags"."user_id" = ${userId}
        ON CONFLICT DO NOTHING
        RETURNING "tag_id" AS "id"`;
      for (const { id } of added) changedTags.add(id);
    }

    const newRewatches = missingFrom(
      shelfTitles.flatMap((title) =>
        title.rewatches.map((rewatch) => ({
          userId,
          titleId: titleIds.get(titleKey(title))!,
          watchedAt: toDate(rewatch.watchedAt),
          rating: rewatch.rating ?? null,
          isRewatch: true,
          createdAt: toDate(rewatch.createdAt) ?? new Date(),
        })),
      ),
      await tx.watch.findMany({
        where: { userId, isRewatch: true },
        select: { titleId: true, watchedAt: true, rating: true },
      }),
      ({ titleId, watchedAt, rating }) => JSON.stringify([titleId, watchedAt, rating]),
    );
    for (const batch of batches(newRewatches)) {
      await tx.watch.createMany({ data: batch });
    }

    // 4. Seasons and episodes that the progress and the history refer to
    const seasonKey = (titleId: string, seasonNumber: number) => `${titleId}:${seasonNumber}`;
    const episodeKey = (seasonId: string, episodeNumber: number) => `${seasonId}:${episodeNumber}`;
    const watched = data.episodes.flatMap((episode) => {
      const titleId = titleIds.get(titleKey(episode));
      return titleId ? [{ ...episode, titleId }] : [];
    });
    const events = data.history.flatMap((event) => {
      const titleId = titleIds.get(titleKey(event));
      return titleId ? [{ ...event, titleId }] : [];
    });
    const eventEpisodes = events.flatMap(({ titleId, seasonNumber, episodeNumber }) =>
      seasonNumber != null && episodeNumber != null
        ? [{ titleId, seasonNumber, episodeNumber, episodeName: null }]
        : [],
    );
    const neededEpisodes = [...eventEpisodes, ...watched];

    // Later rows win, so the season details from the backup come after the bare numbers.
    const seasonRows = uniqueBy(
      [
        ...neededEpisodes.map(({ titleId, seasonNumber }) => ({
          titleId,
          seasonNumber,
          name: null,
          episodeCount: 0,
        })),
        ...described.flatMap((title) =>
          title.seasons.map((season) => ({
            titleId: titleIds.get(titleKey(title))!,
            seasonNumber: season.seasonNumber,
            name: season.name ?? null,
            episodeCount: season.episodeCount,
          })),
        ),
      ],
      (season) => seasonKey(season.titleId, season.seasonNumber),
    );
    for (const batch of batches(seasonRows)) {
      await tx.season.createMany({ data: batch, skipDuplicates: true });
    }
    const seasonIds = new Map(
      (
        await inBatches([...new Set(seasonRows.map((season) => season.titleId))], (ids) =>
          tx.season.findMany({
            where: { titleId: { in: ids } },
            select: { id: true, titleId: true, seasonNumber: true },
          }),
        )
      ).map((season) => [seasonKey(season.titleId, season.seasonNumber), season.id]),
    );

    const seasonIdOf = (episode: { titleId: string; seasonNumber: number }) =>
      seasonIds.get(seasonKey(episode.titleId, episode.seasonNumber))!;
    const episodeRows = uniqueBy(
      neededEpisodes.map((episode) => ({
        seasonId: seasonIdOf(episode),
        episodeNumber: episode.episodeNumber,
        name: episode.episodeName ?? null,
      })),
      (episode) => episodeKey(episode.seasonId, episode.episodeNumber),
    );
    for (const batch of batches(episodeRows)) {
      await tx.episode.createMany({ data: batch, skipDuplicates: true });
    }
    const episodeIds = new Map(
      (
        await inBatches([...new Set(episodeRows.map((episode) => episode.seasonId))], (ids) =>
          tx.episode.findMany({
            where: { seasonId: { in: ids } },
            select: { id: true, seasonId: true, episodeNumber: true },
          }),
        )
      ).map((episode) => [episodeKey(episode.seasonId, episode.episodeNumber), episode.id]),
    );

    // 5. Watched episodes
    const progress = new Map(
      (
        await tx.userEpisode.findMany({
          where: { userId },
          select: { episodeId: true, watchedAt: true },
        })
      ).map((entry) => [entry.episodeId, entry.watchedAt.getTime()]),
    );
    const changedProgress = uniqueBy(
      watched.map((episode) => ({
        userId,
        episodeId: episodeIds.get(episodeKey(seasonIdOf(episode), episode.episodeNumber))!,
        watchedAt: new Date(episode.watchedAt),
      })),
      (entry) => entry.episodeId,
    ).filter((entry) => progress.get(entry.episodeId) !== entry.watchedAt.getTime());
    for (const batch of batches(changedProgress)) {
      await tx.userEpisode.deleteMany({
        where: { userId, episodeId: { in: batch.map((entry) => entry.episodeId) } },
      });
      await tx.userEpisode.createMany({ data: batch });
    }

    // 6. History
    const newEvents = missingFrom(
      events.map(({ titleId, seasonNumber, episodeNumber, action, occurredAt }) => ({
        userId,
        titleId,
        episodeId:
          seasonNumber != null && episodeNumber != null
            ? episodeIds.get(episodeKey(seasonIdOf({ titleId, seasonNumber }), episodeNumber))!
            : null,
        action,
        occurredAt: new Date(occurredAt),
      })),
      await tx.watchHistory.findMany({
        where: { userId },
        select: { titleId: true, episodeId: true, action: true, occurredAt: true },
      }),
      (event) =>
        JSON.stringify([event.titleId, event.episodeId, event.action, event.occurredAt.getTime()]),
    );
    for (const batch of batches(newEvents)) {
      await tx.watchHistory.createMany({ data: batch });
    }

    return {
      titles: changedEntries.length,
      episodes: changedProgress.length,
      history: newEvents.length,
      tags: changedTags.size,
      rewatches: newRewatches.length,
      skipped: data.episodes.length - watched.length + (data.history.length - events.length),
    };
  }, RESTORE_TRANSACTION);
}
