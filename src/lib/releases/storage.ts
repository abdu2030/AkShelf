import type { Title } from "@prisma/client";
import { prisma } from "@/lib/db";
import { metadataService } from "@/lib/metadata/service";
import type { ExternalSource, TitleUpdate } from "@/lib/metadata/types";

/** More would take too long for one answer of the job. The next check goes on with the others. */
const MAX_SEASONS = 20;

/**
 * Replaces the release dates of a title, because episodes are moved and cancelled. Seasons before
 * the first one in the answer stay: the catalogue only tells about the current ones. A length that
 * the catalogue no longer knows stays as well.
 */
export async function saveUpdate(
  titleId: string,
  { releases, runtime, isFilm, episodes }: TitleUpdate,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // First, because it makes a second refresh of the same title wait for this one.
    await tx.title.update({
      where: { id: titleId },
      data: {
        releasesCheckedAt: new Date(),
        ...(runtime !== null && { runtime }),
        ...(isFilm !== null && { isFilm }),
      },
    });
    const first = releases.length > 0 ? Math.min(...releases.map(({ season }) => season)) : 0;
    await tx.release.deleteMany({ where: { titleId, season: { gte: first } } });
    await tx.release.createMany({
      data: releases.map((release) => ({
        ...release,
        titleId,
        airsOn: new Date(release.airsOn),
      })),
    });
    if (episodes.length === 0) return;
    // In SQL, because Prisma would need a query for each episode
    await tx.$executeRaw`
      UPDATE episodes e SET runtime = (length->>'runtime')::int
      FROM jsonb_array_elements(${JSON.stringify(episodes)}::jsonb) AS length, seasons s
      WHERE s.title_id = ${titleId} AND s.season_number = (length->>'season')::int
        AND e.season_id = s.id AND e.episode_number = (length->>'episode')::int
        AND e.runtime IS DISTINCT FROM (length->>'runtime')::int`;
  });
}

/**
 * The seasons with watched episodes of which nobody knows yet how long they are. Those that miss the
 * most come first: a season with one episode that the catalogue does not know must not take the turn
 * of one that was never asked for.
 */
async function findSeasonsWithoutLengths(titleId: string): Promise<number[]> {
  const seasons = await prisma.$queryRaw<{ seasonNumber: number }[]>`
    SELECT s.season_number AS "seasonNumber"
    FROM seasons s JOIN episodes e ON e.season_id = s.id
    WHERE s.title_id = ${titleId} AND e.runtime IS NULL
      AND EXISTS (SELECT 1 FROM user_episodes ue WHERE ue.episode_id = e.id)
    GROUP BY s.season_number
    ORDER BY count(*) DESC, s.season_number DESC
    LIMIT ${MAX_SEASONS}`;
  return seasons.map(({ seasonNumber }) => seasonNumber);
}

/**
 * Asks the catalogue when a title comes out and how long it is, and saves the answer. Throws if the
 * catalogue has none: what was saved before stays.
 */
export async function refreshReleases(
  title: Pick<Title, "id" | "externalSource" | "externalId" | "type">,
): Promise<void> {
  const update = await metadataService.getUpdate(
    title.externalSource as ExternalSource,
    title.externalId,
    title.type,
    title.type === "TV" ? await findSeasonsWithoutLengths(title.id) : [],
  );
  await saveUpdate(title.id, update);
}
