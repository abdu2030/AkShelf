import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sortTags, toTagColor } from "@/lib/tags/tag";
import {
  BACKUP_VERSION,
  ExportDataJson,
  ExportTitleItem,
  ExportEpisodeItem,
  ExportHistoryItem,
} from "./types";

/**
 * All queries see the shelf as it was at the first one. A change in between would otherwise be in
 * the file by half, such as an episode without the new status of its title.
 */
const inOneMoment = <T>(read: (tx: Prisma.TransactionClient) => Promise<T>) =>
  prisma.$transaction(read, {
    isolationLevel: "RepeatableRead",
    maxWait: 10_000,
    timeout: 60_000,
  });

/** All tags that are in use, and what each title on the shelf has of tags and rewatches. */
async function readTagsAndRewatches(tx: Prisma.TransactionClient, userId: string) {
  const tags = sortTags(
    await tx.tag.findMany({
      where: { userId, titles: { some: {} } },
      include: { titles: { select: { titleId: true } } },
    }),
  );
  const rewatches = await tx.watch.findMany({
    where: { userId, isRewatch: true },
    orderBy: [{ watchedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
  const tagsOf = new Map<string, string[]>();
  for (const { name, titles } of tags) {
    for (const { titleId } of titles) tagsOf.set(titleId, [...(tagsOf.get(titleId) ?? []), name]);
  }
  return { tags, rewatches, tagsOf, rewatchesOf: Map.groupBy(rewatches, (watch) => watch.titleId) };
}

/** What a backup needs to describe a title in an empty database. */
const TITLE_DETAILS = {
  title: true,
  type: true,
  year: true,
  overview: true,
  posterUrl: true,
  backdropUrl: true,
  genres: true,
  runtime: true,
  isFilm: true,
  externalSource: true,
  externalId: true,
  seasons: {
    select: { seasonNumber: true, name: true, episodeCount: true },
    orderBy: { seasonNumber: "asc" },
  },
} as const;

/**
 * Escapes a cell value for RFC 4180 compliant CSV formatting.
 * Text that a spreadsheet would run as a formula gets a leading apostrophe, because titles come
 * from public catalogs that anyone can edit.
 */
export function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates a full structured JSON backup of the user's personal shelf,
 * including tracking state, notes, tags, rewatches, episode progress, and audit history.
 */
export const generateJsonExport = (userId: string): Promise<ExportDataJson> =>
  inOneMoment((tx) => readBackup(tx, userId));

async function readBackup(tx: Prisma.TransactionClient, userId: string): Promise<ExportDataJson> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });

  if (!user) {
    throw new Error(`User with ID ${userId} not found.`);
  }

  // 1. Fetch tracked titles
  const { tags, rewatches, tagsOf, rewatchesOf } = await readTagsAndRewatches(tx, userId);
  const userTitles = await tx.userTitle.findMany({
    where: { userId },
    include: { title: { select: TITLE_DETAILS } },
    orderBy: { createdAt: "asc" },
  });

  const exportTitles: ExportTitleItem[] = userTitles.map((ut) => ({
    ...ut.title,
    status: ut.status,
    rating: ut.rating,
    startedAt: ut.startedAt ? ut.startedAt.toISOString() : null,
    watchedAt: ut.watchedAt ? ut.watchedAt.toISOString() : null,
    createdAt: ut.createdAt.toISOString(),
    updatedAt: ut.updatedAt.toISOString(),
    note: ut.note,
    tags: tagsOf.get(ut.titleId) ?? [],
    rewatches: (rewatchesOf.get(ut.titleId) ?? []).map((rewatch) => ({
      watchedAt: rewatch.watchedAt?.toISOString() ?? null,
      rating: rewatch.rating,
      createdAt: rewatch.createdAt.toISOString(),
    })),
  }));

  // 2. Fetch episode progress
  const userEpisodes = await tx.userEpisode.findMany({
    where: { userId },
    include: {
      episode: {
        include: {
          season: {
            include: {
              title: true,
            },
          },
        },
      },
    },
    orderBy: { watchedAt: "asc" },
  });

  const exportEpisodes: ExportEpisodeItem[] = userEpisodes.map((ue) => ({
    externalSource: ue.episode.season.title.externalSource,
    externalId: ue.episode.season.title.externalId,
    titleName: ue.episode.season.title.title,
    seasonNumber: ue.episode.season.seasonNumber,
    episodeNumber: ue.episode.episodeNumber,
    episodeName: ue.episode.name,
    watchedAt: ue.watchedAt.toISOString(),
  }));

  // 3. Fetch watch history audit log
  const historyEntries = await tx.watchHistory.findMany({
    where: { userId },
    include: {
      title: true,
      episode: {
        include: {
          season: true,
        },
      },
    },
    orderBy: { occurredAt: "asc" },
  });

  const exportHistory: ExportHistoryItem[] = historyEntries.map((h) => ({
    externalSource: h.title.externalSource,
    externalId: h.title.externalId,
    titleName: h.title.title,
    action: h.action,
    occurredAt: h.occurredAt.toISOString(),
    seasonNumber: h.episode?.season?.seasonNumber ?? null,
    episodeNumber: h.episode?.episodeNumber ?? null,
  }));

  // 4. Titles that were removed from the shelf but still have history or watched episodes
  const otherTitles = await tx.title.findMany({
    where: {
      userTitles: { none: { userId } },
      OR: [
        { watchHistory: { some: { userId } } },
        { seasons: { some: { episodes: { some: { userEpisodes: { some: { userId } } } } } } },
      ],
    },
    select: TITLE_DETAILS,
    orderBy: { createdAt: "asc" },
  });

  return {
    app: "AkShelf",
    version: `${BACKUP_VERSION}.0.0`,
    schemaVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      email: user.email,
    },
    stats: {
      totalTitles: exportTitles.length,
      totalEpisodes: exportEpisodes.length,
      totalHistory: exportHistory.length,
      totalNotes: exportTitles.filter((title) => title.note).length,
      totalTags: tags.length,
      totalRewatches: rewatches.length,
    },
    titles: exportTitles,
    otherTitles,
    tags: tags.map(({ name, color, createdAt }) => ({
      name,
      color: toTagColor(color),
      createdAt: createdAt.toISOString(),
    })),
    episodes: exportEpisodes,
    history: exportHistory,
  };
}

/**
 * Generates an RFC 4180 compliant CSV export of the user's library,
 * ideal for spreadsheets (Excel, Google Sheets) or external tracker migrations.
 */
export async function generateCsvExport(userId: string): Promise<string> {
  const { userTitles, tagsOf, rewatchesOf } = await inOneMoment(async (tx) => ({
    ...(await readTagsAndRewatches(tx, userId)),
    userTitles: await tx.userTitle.findMany({
      where: { userId },
      include: { title: true },
      orderBy: { createdAt: "asc" },
    }),
  }));

  const headers = [
    "Title",
    "Type",
    "Status",
    "Rating",
    "StartedAt",
    "WatchedAt",
    "ReleaseYear",
    "ExternalSource",
    "ExternalId",
    "AddedAt",
    "Tags",
    "Rewatches",
    "Note",
  ];

  const rows = userTitles.map((ut) => [
    escapeCsv(ut.title.title),
    escapeCsv(ut.title.type),
    escapeCsv(ut.status),
    escapeCsv(ut.rating !== null ? ut.rating : ""),
    escapeCsv(ut.startedAt ? ut.startedAt.toISOString().split("T")[0] : ""),
    escapeCsv(ut.watchedAt ? ut.watchedAt.toISOString().split("T")[0] : ""),
    escapeCsv(ut.title.year ?? ""),
    escapeCsv(ut.title.externalSource),
    escapeCsv(ut.title.externalId),
    escapeCsv(ut.createdAt.toISOString().split("T")[0]),
    escapeCsv((tagsOf.get(ut.titleId) ?? []).join("; ")),
    escapeCsv(
      (rewatchesOf.get(ut.titleId) ?? [])
        .map(({ watchedAt }) => watchedAt?.toISOString().split("T")[0] ?? "unknown date")
        .join("; "),
    ),
    escapeCsv(ut.note),
  ]);

  return [headers.join(","), ...rows.map((row) => row.join(","))].join("\r\n");
}
