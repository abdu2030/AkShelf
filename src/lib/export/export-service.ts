import { prisma } from "@/lib/db";
import { ExportDataJson, ExportTitleItem, ExportEpisodeItem, ExportHistoryItem } from "./types";

/** What a backup needs to describe a title in an empty database. */
const TITLE_DETAILS = {
  title: true,
  type: true,
  year: true,
  overview: true,
  posterUrl: true,
  backdropUrl: true,
  genres: true,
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
 * including tracking state, episode progress, and audit history.
 */
export async function generateJsonExport(userId: string): Promise<ExportDataJson> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });

  if (!user) {
    throw new Error(`User with ID ${userId} not found.`);
  }

  // 1. Fetch tracked titles
  const userTitles = await prisma.userTitle.findMany({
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
  }));

  // 2. Fetch episode progress
  const userEpisodes = await prisma.userEpisode.findMany({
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
  const historyEntries = await prisma.watchHistory.findMany({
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
  const otherTitles = await prisma.title.findMany({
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
    version: "1.0.0",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      email: user.email,
    },
    stats: {
      totalTitles: exportTitles.length,
      totalEpisodes: exportEpisodes.length,
      totalHistory: exportHistory.length,
    },
    titles: exportTitles,
    otherTitles,
    episodes: exportEpisodes,
    history: exportHistory,
  };
}

/**
 * Generates an RFC 4180 compliant CSV export of the user's library,
 * ideal for spreadsheets (Excel, Google Sheets) or external tracker migrations.
 */
export async function generateCsvExport(userId: string): Promise<string> {
  const userTitles = await prisma.userTitle.findMany({
    where: { userId },
    include: { title: true },
    orderBy: { createdAt: "asc" },
  });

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
  ]);

  return [headers.join(","), ...rows.map((row) => row.join(","))].join("\r\n");
}
