"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { ensureSeasonRecord, persistTitleSeasons } from "@/lib/season/storage";
import { persistSeasonEpisodes } from "@/lib/episode/storage";
import {
  entryStateOf,
  loadCompletionSeasons,
  reconcileEpisodeStatus,
} from "@/lib/progress/tracking-status";
import { undoProgress, untickEpisodes } from "@/lib/progress/undo";
import { metadataService } from "@/lib/metadata/service";
import { safeLogger, sanitizeErrorMessage } from "@/lib/security/sanitizer";
import { keepOldDate } from "@/lib/watches/watch";
import {
  batchSeasonSchema,
  batchSeriesSchema,
  fetchSeasonEpisodesSchema,
  syncSeasonEpisodesSchema,
  syncTitleSeasonsSchema,
  toggleEpisodeSchema,
  undoProgressSchema,
  updateTitleDatesSchema,
  updateTitleRatingSchema,
  updateTitleStatusSchema,
  BatchSeasonInput,
  BatchSeriesInput,
  EntryState,
  FetchSeasonEpisodesInput,
  ProgressChange,
  SyncSeasonEpisodesInput,
  SyncTitleSeasonsInput,
  ToggleEpisodeInput,
  UndoProgressInput,
  UpdateTitleDatesInput,
  UpdateTitleRatingInput,
  UpdateTitleStatusInput,
} from "@/lib/validation/tracking";

export type TrackingActionResult = {
  success: boolean;
  error?: string;
  watched?: boolean;
  seasonNumber?: number;
  episodeNumber?: number;
  count?: number;
  status?: string | null;
  statusTransitioned?: boolean;
  previousStatus?: string | null;
  /** What a change of episodes replaced, for `undoProgressAction`. */
  change?: ProgressChange;
  /** The title was not removed, because it has a note. */
  hasNote?: boolean;
  rating?: number | null;
  startedAt?: Date | null;
  watchedAt?: Date | null;
  seasons?: Array<{
    seasonNumber: number;
    name: string | null;
    episodeCount: number;
  }>;
  episodes?: Array<{
    episodeNumber: number;
    name: string | null;
    airDate?: string | null;
    runtime?: number | null;
  }>;
};

/** Answer to every request without a session. Nothing is read or written for it. */
const SIGNED_OUT: TrackingActionResult = {
  success: false,
  error: SIGNED_OUT_MESSAGE,
};

/**
 * Server action to toggle progress for a single episode (Day 20)
 * Validates input, verifies authenticated user, updates UserEpisode,
 * reconciles UserTitle completion status, and writes an audit log in WatchHistory.
 */
export async function toggleEpisodeProgressAction(
  rawInput: ToggleEpisodeInput,
): Promise<TrackingActionResult> {
  const parsed = toggleEpisodeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error:
        "Invalid episode tracking input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const {
    titleExternalSource,
    titleExternalId,
    seasonNumber,
    episodeNumber,
    watched,
    titleName,
    mediaType,
    episodeName,
  } = parsed.data;

  // Derive authenticated user ID securely from server session
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    const completionSeasons = watched
      ? await loadCompletionSeasons(titleExternalSource, titleExternalId, mediaType)
      : null;
    let resolvedDbTitleId: string | null = null;
    let statusTransitioned = false;
    let previousStatus: string | null = null;
    let currentStatus: string | null = null;
    let change: ProgressChange | undefined;

    await prisma.$transaction(async (tx) => {
      const now = new Date();
      let unticked: ProgressChange["unticked"] = [];

      // 1. Ensure Title exists in database
      const title = await tx.title.upsert({
        where: {
          externalSource_externalId: {
            externalSource: titleExternalSource,
            externalId: titleExternalId,
          },
        },
        update: {},
        create: {
          externalSource: titleExternalSource,
          externalId: titleExternalId,
          title: titleName || `${titleExternalSource}:${titleExternalId}`,
          type: mediaType || "TV",
        },
      });

      resolvedDbTitleId = title.id;

      // 2. Ensure Season exists in database
      const season = await tx.season.upsert({
        where: {
          titleId_seasonNumber: {
            titleId: title.id,
            seasonNumber,
          },
        },
        update: {},
        create: {
          titleId: title.id,
          seasonNumber,
          name: `Season ${seasonNumber}`,
          episodeCount:
            completionSeasons?.find((s) => s.seasonNumber === seasonNumber)?.episodeCount ?? 0,
        },
      });

      // 3. Ensure Episode exists in database
      const episode = await tx.episode.upsert({
        where: {
          seasonId_episodeNumber: {
            seasonId: season.id,
            episodeNumber,
          },
        },
        update: {},
        create: {
          seasonId: season.id,
          episodeNumber,
          name: episodeName || `Episode ${episodeNumber}`,
        },
      });

      // 4. Update episode progress record
      if (watched) {
        await tx.userEpisode.upsert({
          where: {
            userId_episodeId: {
              userId,
              episodeId: episode.id,
            },
          },
          update: {},
          create: {
            userId,
            episodeId: episode.id,
            watchedAt: now,
          },
        });

        // 6. Record audit action in WatchHistory
        await tx.watchHistory.create({
          data: {
            userId,
            titleId: title.id,
            episodeId: episode.id,
            action: "EPISODE_WATCHED",
            occurredAt: now,
          },
        });
      } else {
        unticked = await untickEpisodes(tx, userId, [episode.id]);

        await tx.watchHistory.create({
          data: {
            userId,
            titleId: title.id,
            episodeId: episode.id,
            action: "EPISODE_UNWATCHED",
            occurredAt: now,
          },
        });
      }
      const result = await reconcileEpisodeStatus(
        tx,
        userId,
        title.id,
        watched,
        completionSeasons,
        now,
      );
      change = { changedAt: now, unticked, before: result.before, after: result.after };
      currentStatus = result.status;
      previousStatus = result.previousStatus;
      statusTransitioned = result.statusTransitioned;
    });

    // Revalidate every supported title URL as well as library views.
    if (resolvedDbTitleId) {
      revalidatePath(`/title/db-${resolvedDbTitleId}`);
      revalidatePath(`/title/${resolvedDbTitleId}`);
    }
    revalidatePath(`/title/${titleExternalSource}-${titleExternalId}`);
    revalidatePath("/watchlist");
    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);
    revalidatePath("/");
    revalidatePath("/library");
    revalidatePath("/history");

    return {
      success: true,
      watched,
      seasonNumber,
      episodeNumber,
      statusTransitioned,
      previousStatus,
      status: currentStatus,
      change,
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to update episode progress:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database mutation failed",
      ),
    };
  }
}

/**
 * Server action to batch-update progress for an entire season (Day 20)
 */
export async function batchSeasonProgressAction(
  rawInput: BatchSeasonInput,
): Promise<TrackingActionResult> {
  const parsed = batchSeasonSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid batch season input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const {
    titleExternalSource,
    titleExternalId,
    seasonNumber,
    watched,
    episodeNumbers,
    titleName,
    mediaType,
  } = parsed.data;

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    const completionSeasons = watched
      ? await loadCompletionSeasons(titleExternalSource, titleExternalId, mediaType)
      : null;
    let resolvedDbTitleId: string | null = null;
    let resolvedStatus: string = watched ? "WATCHING" : "PLAN_TO_WATCH";
    let change: ProgressChange | undefined;

    await withDbRetry(
      () =>
        prisma.$transaction(
          async (tx) => {
            // 1. Ensure Title exists
            const title = await tx.title.upsert({
              where: {
                externalSource_externalId: {
                  externalSource: titleExternalSource,
                  externalId: titleExternalId,
                },
              },
              update: {},
              create: {
                externalSource: titleExternalSource,
                externalId: titleExternalId,
                title: titleName || `${titleExternalSource}:${titleExternalId}`,
                type: mediaType || "TV",
              },
            });

            resolvedDbTitleId = title.id;

            // 2. Ensure Season exists
            const season = await tx.season.upsert({
              where: {
                titleId_seasonNumber: {
                  titleId: title.id,
                  seasonNumber,
                },
              },
              update: {},
              create: {
                titleId: title.id,
                seasonNumber,
                name: `Season ${seasonNumber}`,
                episodeCount:
                  completionSeasons?.find((s) => s.seasonNumber === seasonNumber)?.episodeCount ??
                  0,
              },
            });

            // 3. Upsert episodes: bulk create missing episodes if findMany & createMany exist, else fallback to upsert
            const episodeIds: string[] = [];
            if (
              typeof tx.episode?.createMany === "function" &&
              typeof tx.episode?.findMany === "function"
            ) {
              const existingEpisodes = await tx.episode.findMany({
                where: {
                  seasonId: season.id,
                  episodeNumber: { in: episodeNumbers },
                },
                select: { id: true, episodeNumber: true },
              });

              const existingNumberSet = new Set(existingEpisodes.map((e) => e.episodeNumber));
              const missingNumbers = episodeNumbers.filter((n) => !existingNumberSet.has(n));

              if (missingNumbers.length > 0) {
                await tx.episode.createMany({
                  data: missingNumbers.map((epNum) => ({
                    seasonId: season.id,
                    episodeNumber: epNum,
                    name: `Episode ${epNum}`,
                  })),
                  skipDuplicates: true,
                });
              }

              const allEpisodes = await tx.episode.findMany({
                where: {
                  seasonId: season.id,
                  episodeNumber: { in: episodeNumbers },
                },
                select: { id: true },
              });
              episodeIds.push(...allEpisodes.map((e) => e.id));
            } else {
              for (const epNum of episodeNumbers) {
                const ep = await tx.episode.upsert({
                  where: {
                    seasonId_episodeNumber: {
                      seasonId: season.id,
                      episodeNumber: epNum,
                    },
                  },
                  update: {},
                  create: {
                    seasonId: season.id,
                    episodeNumber: epNum,
                    name: `Episode ${epNum}`,
                  },
                });
                episodeIds.push(ep.id);
              }
            }

            // 4. Batch update UserEpisode records in bulk
            const now = new Date();
            let unticked: ProgressChange["unticked"] = [];

            if (watched) {
              if (typeof tx.userEpisode?.createMany === "function") {
                await tx.userEpisode.createMany({
                  data: episodeIds.map((epId) => ({
                    userId,
                    episodeId: epId,
                    watchedAt: now,
                  })),
                  skipDuplicates: true,
                });
              } else {
                for (const epId of episodeIds) {
                  await tx.userEpisode.upsert({
                    where: {
                      userId_episodeId: {
                        userId,
                        episodeId: epId,
                      },
                    },
                    update: {},
                    create: {
                      userId,
                      episodeId: epId,
                      watchedAt: now,
                    },
                  });
                }
              }

              await tx.watchHistory.create({
                data: {
                  userId,
                  titleId: title.id,
                  action: `SEASON_${seasonNumber}_WATCHED`,
                  occurredAt: now,
                },
              });
            } else {
              unticked = await untickEpisodes(tx, userId, episodeIds);

              await tx.watchHistory.create({
                data: {
                  userId,
                  titleId: title.id,
                  action: `SEASON_${seasonNumber}_UNWATCHED`,
                  occurredAt: now,
                },
              });
            }

            const result = await reconcileEpisodeStatus(
              tx,
              userId,
              title.id,
              watched,
              completionSeasons,
              now,
            );
            change = { changedAt: now, unticked, before: result.before, after: result.after };
            resolvedStatus = result.status;

            return title;
          },
          {
            maxWait: 10000,
            timeout: 30000,
          },
        ),
      { label: "batchSeasonProgressAction" },
    );

    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);
    revalidatePath(`/title/${titleExternalSource}-${titleExternalId}`);
    if (resolvedDbTitleId) {
      revalidatePath(`/title/db-${resolvedDbTitleId}`);
      revalidatePath(`/title/${resolvedDbTitleId}`);
    }
    revalidatePath("/");
    revalidatePath("/library");
    revalidatePath("/watchlist");
    revalidatePath("/history");

    return {
      success: true,
      watched,
      seasonNumber,
      count: episodeNumbers.length,
      status: resolvedStatus,
      change,
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to batch update season:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database batch mutation failed",
      ),
    };
  }
}

/**
 * Server action to update watch status for a title on the user's shelf (Day 22)
 * Supports: WATCHED, WATCHING, PLAN_TO_WATCH, ON_HOLD, DROPPED, or null (remove from shelf).
 * Atomic transaction ensures Title exists, updates UserTitle with appropriate timestamps,
 * logs action in WatchHistory, and revalidates relevant routes.
 */
export async function updateTitleStatusAction(
  rawInput: UpdateTitleStatusInput,
): Promise<TrackingActionResult> {
  const parsed = updateTitleStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid status update input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const {
    titleExternalSource,
    titleExternalId,
    status,
    discardNote = false,
    titleName,
    mediaType,
    rating,
    startedAt,
    watchedAt,
    seasons,
  } = parsed.data;

  let { posterUrl, backdropUrl, year, overview, genres } = parsed.data;

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  // Auto-enrich poster and metadata if not explicitly provided
  if (!posterUrl && titleExternalSource && titleExternalId) {
    try {
      const meta = await metadataService.getTitleDetails(
        titleExternalSource,
        titleExternalId,
        mediaType,
      );
      if (meta) {
        if (!posterUrl) posterUrl = meta.posterUrl || null;
        if (!backdropUrl) backdropUrl = meta.backdropUrl || null;
        if (year === undefined || year === null) year = meta.year || null;
        if (!overview) overview = meta.overview || null;
        if (!genres || genres.length === 0) genres = meta.genres || [];
      }
    } catch {
      // Graceful fallback if external provider is offline
    }
  }

  try {
    let resolvedDbTitleId: string | null = null;
    let hasNote = false;

    await prisma.$transaction(async (tx) => {
      // 1. Ensure Title exists in database with enriched metadata
      const title = await tx.title.upsert({
        where: {
          externalSource_externalId: {
            externalSource: titleExternalSource,
            externalId: titleExternalId,
          },
        },
        update: {
          ...(titleName ? { title: titleName } : {}),
          ...(mediaType ? { type: mediaType } : {}),
          ...(year !== undefined && year !== null ? { year } : {}),
          ...(posterUrl ? { posterUrl } : {}),
          ...(backdropUrl ? { backdropUrl } : {}),
          ...(overview ? { overview } : {}),
          ...(genres && genres.length > 0 ? { genres } : {}),
        },
        create: {
          externalSource: titleExternalSource,
          externalId: titleExternalId,
          title: titleName || `${titleExternalSource}:${titleExternalId}`,
          type: mediaType || "TV",
          year: year || null,
          posterUrl: posterUrl || null,
          backdropUrl: backdropUrl || null,
          overview: overview || null,
          genres: genres || [],
        },
      });

      resolvedDbTitleId = title.id;

      // 1.5. Persist season summaries for episodic TV/anime titles (Day 30)
      if (status !== null && seasons && seasons.length > 0) {
        await persistTitleSeasons(tx, title.id, seasons);
      }

      // 2. If status is null, untrack / remove title from shelf
      if (status === null) {
        const entry = { userId, titleId: title.id };
        // Asked here and not on the page, which may not know of a note from another device.
        const { count } = await tx.userTitle.deleteMany({
          where: discardNote ? entry : { ...entry, note: null },
        });
        if (count === 0 && (await tx.userTitle.count({ where: entry })) > 0) {
          hasNote = true;
          return;
        }

        await tx.watchHistory.create({
          data: {
            userId,
            titleId: title.id,
            action: "TITLE_REMOVED",
            occurredAt: new Date(),
          },
        });
      } else {
        // 3. Status is being set or updated
        const existing = await tx.userTitle.findUnique({
          where: {
            userId_titleId: {
              userId,
              titleId: title.id,
            },
          },
        });

        const now = new Date();
        const explicitWatchedAt = watchedAt
          ? new Date(watchedAt)
          : watchedAt === null
            ? null
            : undefined;
        const explicitStartedAt = startedAt
          ? new Date(startedAt)
          : startedAt === null
            ? null
            : undefined;

        const finalWatchedAt = keepOldDate(
          existing?.watchedAt,
          explicitWatchedAt !== undefined
            ? explicitWatchedAt
            : status === "WATCHED"
              ? (existing?.watchedAt ?? now)
              : null,
          now,
        );

        const finalStartedAt =
          explicitStartedAt !== undefined
            ? explicitStartedAt
            : status === "WATCHING"
              ? existing?.startedAt || now
              : existing?.startedAt;

        await tx.userTitle.upsert({
          where: {
            userId_titleId: {
              userId,
              titleId: title.id,
            },
          },
          update: {
            status,
            ...(rating !== undefined ? { rating } : {}),
            watchedAt: finalWatchedAt,
            startedAt: finalStartedAt,
            updatedAt: now,
          },
          create: {
            userId,
            titleId: title.id,
            status,
            rating: rating ?? null,
            watchedAt:
              explicitWatchedAt !== undefined
                ? explicitWatchedAt
                : status === "WATCHED"
                  ? now
                  : null,
            startedAt:
              explicitStartedAt !== undefined
                ? explicitStartedAt
                : status === "WATCHING"
                  ? now
                  : null,
          },
        });

        await tx.watchHistory.create({
          data: {
            userId,
            titleId: title.id,
            action: `STATUS_${status}`,
            occurredAt: now,
          },
        });
      }
    });

    if (hasNote) {
      // The text is for a page that was opened before an update and cannot ask.
      return {
        success: false,
        hasNote,
        error: "This title has a note. Reload the page, then remove it.",
      };
    }

    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);
    if (resolvedDbTitleId) {
      revalidatePath(`/title/db-${resolvedDbTitleId}`);
      revalidatePath(`/title/${resolvedDbTitleId}`);
    }
    revalidatePath("/");
    revalidatePath("/library");
    revalidatePath("/watchlist");
    revalidatePath("/history");

    return {
      success: true,
      status,
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to update title status:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database status mutation failed",
      ),
    };
  }
}

/**
 * Server action to update personal 1–10 rating for a title on the user's shelf (Day 24)
 * Supports: rating 1 to 10, or null (clear rating).
 * Atomically ensures Title exists, updates UserTitle rating (creating UserTitle if not tracked yet),
 * logs action in WatchHistory, and revalidates relevant routes.
 */
export async function updateTitleRatingAction(
  rawInput: UpdateTitleRatingInput,
): Promise<TrackingActionResult> {
  const parsed = updateTitleRatingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid rating input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const {
    titleExternalSource,
    titleExternalId,
    rating,
    titleName,
    mediaType,
    posterUrl,
    backdropUrl,
    year,
    overview,
    genres,
  } = parsed.data;

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    let resolvedDbTitleId: string | null = null;

    await prisma.$transaction(async (tx) => {
      // 1. Ensure Title exists in database
      const title = await tx.title.upsert({
        where: {
          externalSource_externalId: {
            externalSource: titleExternalSource,
            externalId: titleExternalId,
          },
        },
        update: {
          ...(titleName ? { title: titleName } : {}),
          ...(mediaType ? { type: mediaType } : {}),
          ...(year !== undefined && year !== null ? { year } : {}),
          ...(posterUrl ? { posterUrl } : {}),
          ...(backdropUrl ? { backdropUrl } : {}),
          ...(overview ? { overview } : {}),
          ...(genres && genres.length > 0 ? { genres } : {}),
        },
        create: {
          externalSource: titleExternalSource,
          externalId: titleExternalId,
          title: titleName || `${titleExternalSource}:${titleExternalId}`,
          type: mediaType || "TV",
          year: year || null,
          posterUrl: posterUrl || null,
          backdropUrl: backdropUrl || null,
          overview: overview || null,
          genres: genres || [],
        },
      });

      resolvedDbTitleId = title.id;

      const now = new Date();

      if (rating === null) {
        // Clear rating on existing UserTitle
        await tx.userTitle.updateMany({
          where: {
            userId,
            titleId: title.id,
          },
          data: {
            rating: null,
            updatedAt: now,
          },
        });

        await tx.watchHistory.create({
          data: {
            userId,
            titleId: title.id,
            action: "RATING_CLEARED",
            occurredAt: now,
          },
        });
      } else {
        // Upsert UserTitle with rating. If not tracked yet, default status to WATCHED
        await tx.userTitle.upsert({
          where: {
            userId_titleId: {
              userId,
              titleId: title.id,
            },
          },
          update: {
            rating,
            updatedAt: now,
          },
          create: {
            userId,
            titleId: title.id,
            status: "WATCHED",
            rating,
            watchedAt: now,
            startedAt: now,
          },
        });

        await tx.watchHistory.create({
          data: {
            userId,
            titleId: title.id,
            action: `RATED_${rating}`,
            occurredAt: now,
          },
        });
      }
    });

    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);
    if (resolvedDbTitleId) {
      revalidatePath(`/title/db-${resolvedDbTitleId}`);
      revalidatePath(`/title/${resolvedDbTitleId}`);
    }
    revalidatePath("/");
    revalidatePath("/library");
    revalidatePath("/watchlist");
    revalidatePath("/history");

    return {
      success: true,
      rating,
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to update title rating:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database rating mutation failed",
      ),
    };
  }
}

/**
 * Server action to update optional watchedAt and startedAt dates for a title on the user's shelf (Day 25)
 * Atomically ensures Title exists, updates UserTitle dates,
 * logs action in WatchHistory, and revalidates relevant routes.
 */
export async function updateTitleDatesAction(
  rawInput: UpdateTitleDatesInput,
): Promise<TrackingActionResult> {
  const parsed = updateTitleDatesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid date input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const {
    titleExternalSource,
    titleExternalId,
    startedAt,
    watchedAt,
    titleName,
    mediaType,
    posterUrl,
    backdropUrl,
    year,
    overview,
    genres,
  } = parsed.data;

  const session = await auth();
  const userId = session?.user?.id;

  const parsedStartedAt = startedAt ? new Date(startedAt) : startedAt === null ? null : undefined;
  const parsedWatchedAt = watchedAt ? new Date(watchedAt) : watchedAt === null ? null : undefined;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    let resolvedDbTitleId: string | null = null;

    await prisma.$transaction(async (tx) => {
      // 1. Ensure Title exists in database
      const title = await tx.title.upsert({
        where: {
          externalSource_externalId: {
            externalSource: titleExternalSource,
            externalId: titleExternalId,
          },
        },
        update: {
          ...(titleName ? { title: titleName } : {}),
          ...(mediaType ? { type: mediaType } : {}),
          ...(year !== undefined && year !== null ? { year } : {}),
          ...(posterUrl ? { posterUrl } : {}),
          ...(backdropUrl ? { backdropUrl } : {}),
          ...(overview ? { overview } : {}),
          ...(genres && genres.length > 0 ? { genres } : {}),
        },
        create: {
          externalSource: titleExternalSource,
          externalId: titleExternalId,
          title: titleName || `${titleExternalSource}:${titleExternalId}`,
          type: mediaType || "TV",
          year: year || null,
          posterUrl: posterUrl || null,
          backdropUrl: backdropUrl || null,
          overview: overview || null,
          genres: genres || [],
        },
      });

      resolvedDbTitleId = title.id;

      const now = new Date();

      await tx.userTitle.upsert({
        where: {
          userId_titleId: {
            userId,
            titleId: title.id,
          },
        },
        update: {
          ...(parsedStartedAt !== undefined ? { startedAt: parsedStartedAt } : {}),
          ...(parsedWatchedAt !== undefined ? { watchedAt: parsedWatchedAt } : {}),
          updatedAt: now,
        },
        create: {
          userId,
          titleId: title.id,
          status: parsedWatchedAt ? "WATCHED" : parsedStartedAt ? "WATCHING" : "PLAN_TO_WATCH",
          startedAt: parsedStartedAt ?? null,
          watchedAt: parsedWatchedAt ?? null,
        },
      });

      await tx.watchHistory.create({
        data: {
          userId,
          titleId: title.id,
          action: "DATES_UPDATED",
          occurredAt: now,
        },
      });
    });

    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);
    if (resolvedDbTitleId) {
      revalidatePath(`/title/db-${resolvedDbTitleId}`);
      revalidatePath(`/title/${resolvedDbTitleId}`);
    }
    revalidatePath("/");
    revalidatePath("/library");
    revalidatePath("/watchlist");
    revalidatePath("/history");

    return {
      success: true,
      startedAt: parsedStartedAt ?? null,
      watchedAt: parsedWatchedAt ?? null,
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to update title dates:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database date mutation failed",
      ),
    };
  }
}

/**
 * Server action to persist season summaries for a TV or anime title (Day 30).
 * Supports selective season persistence to avoid importing unnecessary records upfront.
 */
export async function syncTitleSeasonsAction(
  rawInput: SyncTitleSeasonsInput,
): Promise<TrackingActionResult> {
  const parsed = syncTitleSeasonsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid season sync input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const {
    titleExternalSource,
    titleExternalId,
    titleName,
    mediaType,
    seasons,
    selectedSeasonNumber,
  } = parsed.data;

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    const persisted = await prisma.$transaction(async (tx) => {
      // 1. Ensure Title exists in database
      const title = await tx.title.upsert({
        where: {
          externalSource_externalId: {
            externalSource: titleExternalSource,
            externalId: titleExternalId,
          },
        },
        update: {},
        create: {
          externalSource: titleExternalSource,
          externalId: titleExternalId,
          title: titleName || `${titleExternalSource}:${titleExternalId}`,
          type: mediaType || "TV",
        },
      });

      // 2. Persist season summaries (selectively if selectedSeasonNumber provided)
      return persistTitleSeasons(tx, title.id, seasons, {
        selectiveSeasonNumbers:
          selectedSeasonNumber !== undefined ? [selectedSeasonNumber] : undefined,
      });
    });

    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);

    return {
      success: true,
      count: persisted.length,
      seasons: persisted.map((s) => ({
        seasonNumber: s.seasonNumber,
        name: s.name,
        episodeCount: s.episodeCount,
      })),
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to sync seasons:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database season mutation failed",
      ),
    };
  }
}

/**
 * Server action to persist episode details for a selected season of a TV or anime title (Day 31).
 * Supports selective episode persistence to avoid importing unnecessary records upfront.
 */
export async function syncSeasonEpisodesAction(
  rawInput: SyncSeasonEpisodesInput,
): Promise<TrackingActionResult> {
  const parsed = syncSeasonEpisodesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid episode sync input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const {
    titleExternalSource,
    titleExternalId,
    seasonNumber,
    seasonName,
    titleName,
    mediaType,
    episodes,
    selectiveEpisodeNumbers,
  } = parsed.data;

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    const persisted = await prisma.$transaction(async (tx) => {
      // 1. Ensure Title exists in database
      const title = await tx.title.upsert({
        where: {
          externalSource_externalId: {
            externalSource: titleExternalSource,
            externalId: titleExternalId,
          },
        },
        update: {},
        create: {
          externalSource: titleExternalSource,
          externalId: titleExternalId,
          title: titleName || `${titleExternalSource}:${titleExternalId}`,
          type: mediaType || "TV",
        },
      });

      // 2. Ensure Season exists in database
      const season = await ensureSeasonRecord(tx, title.id, seasonNumber, {
        name: seasonName,
        episodeCount: episodes.length,
      });

      // 3. Persist episodes for this season
      return persistSeasonEpisodes(tx, season.id, episodes, {
        selectiveEpisodeNumbers,
        updateSeasonCount: true,
      });
    });

    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);

    return {
      success: true,
      count: persisted.length,
      seasonNumber,
      episodes: persisted.map((ep) => ({
        episodeNumber: ep.episodeNumber,
        name: ep.name,
        airDate: ep.airDate,
        runtime: ep.runtime,
      })),
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to sync season episodes:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database episode mutation failed",
      ),
    };
  }
}

/**
 * Server action to fetch and optionally cache/persist episode details for a specific season (Day 32).
 * Enables lazy-loading of episodes when navigating season tabs.
 */
export async function fetchSeasonEpisodesAction(
  rawInput: FetchSeasonEpisodesInput,
): Promise<TrackingActionResult> {
  const parsed = fetchSeasonEpisodesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid fetch season input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const { titleExternalSource, titleExternalId, seasonNumber, titleName, mediaType } = parsed.data;

  const session = await auth();
  if (!session?.user?.id) {
    return SIGNED_OUT;
  }

  try {
    let episodes: Array<{
      episodeNumber: number;
      name: string | null;
      airDate?: string | null;
      runtime?: number | null;
      overview?: string | null;
    }> = [];

    // 1. If TV on TMDB, fetch using metadataService.getTvSeason
    if (titleExternalSource === "tmdb") {
      try {
        const seasonData = await metadataService.getTvSeason(titleExternalId, seasonNumber);
        if (seasonData?.episodes) {
          episodes = seasonData.episodes.map((ep) => ({
            episodeNumber: ep.episodeNumber,
            name: ep.name ?? `Episode ${ep.episodeNumber}`,
            airDate: ep.airDate ?? null,
            runtime: ep.runtime ?? null,
            overview: ep.overview ?? null,
          }));
        }
      } catch (err) {
        console.warn("[TrackingAction] Failed to fetch season from TMDB:", err);
      }
    } else if (titleExternalSource === "anilist") {
      try {
        const titleData = await metadataService.getAnimeDetails(titleExternalId);
        const targetSeason =
          titleData?.seasons?.find((s) => s.seasonNumber === seasonNumber) ||
          titleData?.seasons?.[0];
        if (targetSeason?.episodes) {
          episodes = targetSeason.episodes.map((ep) => ({
            episodeNumber: ep.episodeNumber,
            name: ep.name ?? `Episode ${ep.episodeNumber}`,
            airDate: ep.airDate ?? null,
            runtime: ep.runtime ?? null,
            overview: ep.overview ?? null,
          }));
        }
      } catch (err) {
        console.warn("[TrackingAction] Failed to fetch anime details from AniList:", err);
      }
    }

    // 2. If episodes were found, persist them lazily (Day 31 storage integration)
    if (episodes.length > 0) {
      try {
        await prisma.$transaction(
          async (tx) => {
            const title = await tx.title.upsert({
              where: {
                externalSource_externalId: {
                  externalSource: titleExternalSource,
                  externalId: titleExternalId,
                },
              },
              update: {},
              create: {
                externalSource: titleExternalSource,
                externalId: titleExternalId,
                title: titleName || `${titleExternalSource}:${titleExternalId}`,
                type: mediaType || "TV",
              },
            });

            const season = await ensureSeasonRecord(tx, title.id, seasonNumber, {
              episodeCount: episodes.length,
            });

            await persistSeasonEpisodes(tx, season.id, episodes, {
              updateSeasonCount: true,
            });
          },
          { maxWait: 10000, timeout: 30000 },
        );
      } catch (dbErr) {
        console.warn("[TrackingAction] Failed to lazily persist fetched episodes:", dbErr);
      }
    }

    return {
      success: true,
      seasonNumber,
      count: episodes.length,
      episodes,
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to fetch season episodes:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Failed to fetch season episodes",
      ),
    };
  }
}

/**
 * Server action to mark or unmark an entire TV/anime series as watched in bulk.
 * Updates all seasons and episodes atomically and sets UserTitle status to WATCHED (or PLAN_TO_WATCH).
 */
export async function batchSeriesProgressAction(
  rawInput: BatchSeriesInput,
): Promise<TrackingActionResult> {
  const parsed = batchSeriesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid batch series input: " + parsed.error.issues.map((i) => i.message).join(", "),
    };
  }

  const { titleExternalSource, titleExternalId, watched, titleName, mediaType, seasons } =
    parsed.data;

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    let resolvedDbTitleId: string | null = null;
    let totalEpisodesCount = 0;
    let change: ProgressChange | undefined;

    await prisma.$transaction(
      async (tx) => {
        const title = await tx.title.upsert({
          where: {
            externalSource_externalId: {
              externalSource: titleExternalSource,
              externalId: titleExternalId,
            },
          },
          update: {
            ...(titleName ? { title: titleName } : {}),
            ...(mediaType ? { type: mediaType } : {}),
          },
          create: {
            externalSource: titleExternalSource,
            externalId: titleExternalId,
            title: titleName || `${titleExternalSource}:${titleExternalId}`,
            type: mediaType || "TV",
          },
        });

        resolvedDbTitleId = title.id;

        const targetSeasons = seasons && seasons.length > 0 ? seasons : [];
        const allEpisodeIds: string[] = [];

        for (const s of targetSeasons) {
          const season = await tx.season.upsert({
            where: {
              titleId_seasonNumber: {
                titleId: title.id,
                seasonNumber: s.seasonNumber,
              },
            },
            update: {
              episodeCount: s.episodeCount,
            },
            create: {
              titleId: title.id,
              seasonNumber: s.seasonNumber,
              name: `Season ${s.seasonNumber}`,
              episodeCount: s.episodeCount,
            },
          });

          const epNumbers =
            s.episodeNumbers && s.episodeNumbers.length > 0
              ? s.episodeNumbers
              : Array.from({ length: s.episodeCount }, (_, i) => i + 1);

          if (epNumbers.length > 0) {
            for (const epNum of epNumbers) {
              const ep = await tx.episode.upsert({
                where: {
                  seasonId_episodeNumber: {
                    seasonId: season.id,
                    episodeNumber: epNum,
                  },
                },
                update: {},
                create: {
                  seasonId: season.id,
                  episodeNumber: epNum,
                  name: `Episode ${epNum}`,
                },
              });
              allEpisodeIds.push(ep.id);
            }
          }
        }

        // Also include any episodes already persisted for this title
        const existingEpisodes = await tx.episode.findMany({
          where: {
            season: {
              titleId: title.id,
            },
          },
          select: { id: true },
        });

        const combinedEpisodeIdSet = new Set([
          ...allEpisodeIds,
          ...existingEpisodes.map((e) => e.id),
        ]);
        const combinedEpisodeIds = Array.from(combinedEpisodeIdSet);
        totalEpisodesCount = combinedEpisodeIds.length;

        const now = new Date();
        const existing = await tx.userTitle.findUnique({
          where: { userId_titleId: { userId, titleId: title.id } },
        });
        let unticked: ProgressChange["unticked"] = [];

        if (watched) {
          if (combinedEpisodeIds.length > 0) {
            // Episodes that are ticked already keep their date.
            await tx.userEpisode.createMany({
              data: combinedEpisodeIds.map((epId) => ({
                userId,
                episodeId: epId,
                watchedAt: now,
              })),
              skipDuplicates: true,
            });
          }
        } else {
          unticked = await untickEpisodes(tx, userId, combinedEpisodeIds);
        }

        const after: EntryState = watched
          ? {
              status: "WATCHED",
              startedAt: existing ? existing.startedAt : now,
              watchedAt: existing?.watchedAt ?? now,
            }
          : {
              status: "PLAN_TO_WATCH",
              startedAt: keepOldDate(existing?.startedAt, null, now),
              watchedAt: keepOldDate(existing?.watchedAt, null, now),
            };
        await tx.userTitle.upsert({
          where: { userId_titleId: { userId, titleId: title.id } },
          update: { ...after, updatedAt: now },
          create: { userId, titleId: title.id, ...after },
        });
        await tx.watchHistory.create({
          data: {
            userId,
            titleId: title.id,
            action: watched ? "SERIES_WATCHED" : "SERIES_UNWATCHED",
            occurredAt: now,
          },
        });
        change = { changedAt: now, unticked, before: entryStateOf(existing), after };
      },
      { maxWait: 10000, timeout: 30000 },
    );

    revalidatePath(`/title/${titleExternalSource}:${titleExternalId}`);
    if (resolvedDbTitleId) {
      revalidatePath(`/title/db-${resolvedDbTitleId}`);
      revalidatePath(`/title/${resolvedDbTitleId}`);
    }
    revalidatePath("/");
    revalidatePath("/library");
    revalidatePath("/watchlist");
    revalidatePath("/history");

    return {
      success: true,
      watched,
      count: totalEpisodesCount,
      status: watched ? "WATCHED" : "PLAN_TO_WATCH",
      change,
    };
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to batch update series:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database batch series mutation failed",
      ),
    };
  }
}

/** Takes back what one of the episode actions above changed, with the `change` it returned. */
export async function undoProgressAction(
  rawInput: UndoProgressInput,
): Promise<TrackingActionResult> {
  const parsed = undoProgressSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { success: false, error: "This change cannot be undone. Reload the page." };
  }

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return SIGNED_OUT;
  }

  try {
    await undoProgress(userId, parsed.data);
  } catch (error) {
    safeLogger.error("[TrackingAction] Failed to undo a change of episodes:", error);
    return {
      success: false,
      error: sanitizeErrorMessage(
        error instanceof Error ? error.message : "Database mutation failed",
      ),
    };
  }

  revalidatePath("/title/[id]", "page");
  revalidatePath("/");
  revalidatePath("/library");
  revalidatePath("/watchlist");
  revalidatePath("/history");
  return { success: true };
}
