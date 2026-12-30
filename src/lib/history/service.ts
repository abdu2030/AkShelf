import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { HistoryItem } from "./types";
import { formatHistoryActionSentence, formatHistoryTime } from "./format";

export interface GetWatchHistoryOptions {
  typeFilter?: "ALL" | "MOVIE" | "TV" | "ANIME";
  limit?: number;
  offset?: number;
}

export interface GetWatchHistoryResult {
  items: HistoryItem[];
  totalCount: number;
  hasMore: boolean;
}

/**
 * Retrieves chronological watch history, newest first.
 * Supports media type filtering and pagination.
 * A failed query throws, so that an outage is never shown as an empty history.
 */
export async function getWatchHistory(
  options: GetWatchHistoryOptions = {},
): Promise<GetWatchHistoryResult> {
  const { typeFilter = "ALL", limit = 50, offset = 0 } = options;

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return { items: [], totalCount: 0, hasMore: false };
  }

  const whereClause: {
    userId: string;
    title?: { type: "MOVIE" | "TV" | "ANIME" };
  } = { userId };

  if (typeFilter && typeFilter !== "ALL") {
    whereClause.title = { type: typeFilter };
  }

  const [dbEntries, totalCount] = await Promise.all([
    prisma.watchHistory.findMany({
      where: whereClause,
      orderBy: { occurredAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        title: true,
        episode: {
          include: {
            season: true,
          },
        },
      },
    }),
    prisma.watchHistory.count({ where: whereClause }),
  ]);

  // If authenticated user has no activity yet, return empty list (genuine empty state)
  if (totalCount === 0) {
    return {
      items: [],
      totalCount: 0,
      hasMore: false,
    };
  }

  const items: HistoryItem[] = dbEntries.map((entry) => {
    const seasonNumber = entry.episode?.season?.seasonNumber ?? null;
    const episodeNumber = entry.episode?.episodeNumber ?? null;

    // Extract rating if action is RATED_{x}
    let rating: number | null = null;
    if (entry.action.startsWith("RATED_")) {
      const parsedRating = parseFloat(entry.action.replace("RATED_", ""));
      if (!isNaN(parsedRating)) rating = parsedRating;
    }

    // Extract status if action is STATUS_{s}
    let status: string | null = null;
    if (entry.action.startsWith("STATUS_")) {
      status = entry.action.replace("STATUS_", "");
    }

    const actionSentence = formatHistoryActionSentence(entry.action, {
      seasonNumber,
      episodeNumber,
      rating,
    });

    return {
      id: entry.id,
      titleId: entry.titleId,
      titleName: entry.title.title,
      titleExternalSource: entry.title.externalSource,
      titleExternalId: entry.title.externalId,
      mediaType: entry.title.type as "MOVIE" | "TV" | "ANIME",
      posterUrl: entry.title.posterUrl,
      action: entry.action,
      actionSentence,
      status,
      rating,
      seasonNumber,
      episodeNumber,
      occurredAt: entry.occurredAt.toISOString(),
      timeFormatted: formatHistoryTime(entry.occurredAt),
    };
  });

  return {
    items,
    totalCount,
    hasMore: offset + limit < totalCount,
  };
}

/**
 * Permanently deletes all watch history log entries for a given user.
 * Preserves user titles, ratings, and episode progress.
 */
export async function clearWatchHistory(
  userId: string,
): Promise<{ success: boolean; count: number }> {
  try {
    const result = await withDbRetry(
      () =>
        prisma.watchHistory.deleteMany({
          where: { userId },
        }),
      { label: "clearWatchHistory" },
    );

    return {
      success: true,
      count: result.count,
    };
  } catch (err) {
    console.error("[clearWatchHistory] Error clearing watch history:", err);
    return {
      success: false,
      count: 0,
    };
  }
}
