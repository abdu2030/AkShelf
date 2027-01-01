import { Episode, Prisma, PrismaClient, Season } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ensureSeasonRecord } from "@/lib/season/storage";

export interface EpisodeInput {
  episodeNumber: number;
  name?: string | null;
  airDate?: string | null;
  runtime?: number | null;
  externalId?: string | null;
}

export interface PersistEpisodesOptions {
  /**
   * If provided, only persists the specified episode numbers (e.g. [1, 2, 3]).
   * This prevents importing unnecessary episodes until requested.
   */
  selectiveEpisodeNumbers?: number[];

  /**
   * If true, updates the parent Season's episodeCount to match total episodes count.
   */
  updateSeasonCount?: boolean;
}

/**
 * Saves the episodes of a season: adds the missing ones, and updates the details of the others.
 * Details that are left out (`undefined`) stay as they are. Like `addMissingEpisodes`, it takes as
 * many queries for a thousand episodes as for one.
 */
export async function persistSeasonEpisodes(
  client: Prisma.TransactionClient | PrismaClient,
  seasonId: string,
  episodes: EpisodeInput[],
  options: PersistEpisodesOptions = {},
): Promise<Episode[]> {
  if (!episodes || episodes.length === 0) return [];

  const targetEpisodes = options.selectiveEpisodeNumbers
    ? episodes.filter((ep) => options.selectiveEpisodeNumbers!.includes(ep.episodeNumber))
    : episodes;

  const details = targetEpisodes.map(({ episodeNumber, name, airDate, runtime, externalId }) => ({
    episodeNumber,
    name: name?.trim() || `Episode ${episodeNumber}`,
    airDate,
    runtime,
    externalId,
  }));
  await addMissingEpisodes(
    client,
    details.map(({ episodeNumber }) => ({ seasonId, episodeNumber })),
  );
  // In SQL, because Prisma would need a query for each episode. JSON has no key for `undefined`.
  await client.$executeRaw`
    UPDATE "episodes" SET
      "name" = "new"->>'name',
      "air_date" = CASE WHEN "new" ? 'airDate' THEN "new"->>'airDate' ELSE "air_date" END,
      "runtime" = CASE WHEN "new" ? 'runtime' THEN ("new"->>'runtime')::int ELSE "runtime" END,
      "external_id" =
        CASE WHEN "new" ? 'externalId' THEN "new"->>'externalId' ELSE "external_id" END
    FROM jsonb_array_elements(${JSON.stringify(details)}::jsonb) AS "new"
    WHERE "season_id" = ${seasonId} AND "episode_number" = ("new"->>'episodeNumber')::int`;

  if (options.updateSeasonCount && episodes.length > 0) {
    await client.season.update({
      where: { id: seasonId },
      data: { episodeCount: episodes.length },
    });
  }

  return client.episode.findMany({
    where: { seasonId, episodeNumber: { in: details.map((episode) => episode.episodeNumber) } },
    orderBy: { episodeNumber: "asc" },
  });
}

/**
 * Makes sure that these episodes exist, and leaves the ones that are there as they are. A thousand
 * episodes take as many queries as one: each query waits for the database to answer.
 */
export async function addMissingEpisodes(
  client: Prisma.TransactionClient | PrismaClient,
  episodes: { seasonId: string; episodeNumber: number }[],
): Promise<void> {
  await client.episode.createMany({
    data: episodes.map((episode) => ({ ...episode, name: `Episode ${episode.episodeNumber}` })),
    skipDuplicates: true,
  });
}

/**
 * Fetches all persisted episodes for a season from PostgreSQL, ordered by episodeNumber ascending.
 */
export async function getPersistedEpisodesForSeason(
  seasonId: string,
  client: Prisma.TransactionClient | PrismaClient = prisma,
): Promise<Episode[]> {
  return client.episode.findMany({
    where: { seasonId },
    orderBy: { episodeNumber: "asc" },
  });
}

/**
 * Fetches all persisted episodes for a title and season number from PostgreSQL, ordered by episodeNumber ascending.
 */
export async function getPersistedEpisodesForTitleAndSeason(
  titleId: string,
  seasonNumber: number,
  client: Prisma.TransactionClient | PrismaClient = prisma,
): Promise<Episode[]> {
  const season = await client.season.findUnique({
    where: {
      titleId_seasonNumber: {
        titleId,
        seasonNumber,
      },
    },
    select: { id: true },
  });

  if (!season) return [];

  return client.episode.findMany({
    where: { seasonId: season.id },
    orderBy: { episodeNumber: "asc" },
  });
}

/**
 * Atomically ensures a single episode record exists for a season.
 */
export async function ensureEpisodeRecord(
  client: Prisma.TransactionClient | PrismaClient,
  seasonId: string,
  episodeNumber: number,
  metadata?: Partial<EpisodeInput>,
): Promise<Episode> {
  const defaultName = metadata?.name?.trim() || `Episode ${episodeNumber}`;

  return client.episode.upsert({
    where: {
      seasonId_episodeNumber: {
        seasonId,
        episodeNumber,
      },
    },
    create: {
      seasonId,
      episodeNumber,
      name: defaultName,
      airDate: metadata?.airDate ?? null,
      runtime: metadata?.runtime ?? null,
      externalId: metadata?.externalId ?? null,
    },
    update: {
      name: defaultName,
      ...(metadata?.airDate !== undefined ? { airDate: metadata.airDate ?? null } : {}),
      ...(metadata?.runtime !== undefined ? { runtime: metadata.runtime ?? null } : {}),
      ...(metadata?.externalId !== undefined ? { externalId: metadata.externalId ?? null } : {}),
    },
  });
}

/**
 * Composite helper to ensure parent season exists and persist all its episodes.
 */
export async function persistTitleSeasonEpisodes(
  client: Prisma.TransactionClient | PrismaClient,
  titleId: string,
  seasonNumber: number,
  episodes: EpisodeInput[],
  seasonMetadata?: { name?: string | null; episodeCount?: number },
  options: PersistEpisodesOptions = {},
): Promise<{ season: Season; episodes: Episode[] }> {
  const season = await ensureSeasonRecord(client, titleId, seasonNumber, {
    name: seasonMetadata?.name,
    episodeCount: seasonMetadata?.episodeCount ?? episodes.length,
  });

  const persistedEpisodes = await persistSeasonEpisodes(client, season.id, episodes, options);

  return {
    season,
    episodes: persistedEpisodes,
  };
}
