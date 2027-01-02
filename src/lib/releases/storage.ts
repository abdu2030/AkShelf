import type { Title } from "@prisma/client";
import { prisma } from "@/lib/db";
import { metadataService } from "@/lib/metadata/service";
import type { ExternalSource, NormalizedRelease } from "@/lib/metadata/types";

/**
 * Replaces what is saved about a title, because episodes are moved and cancelled. Seasons before the
 * first one in the answer stay: the catalogue only tells about the current ones.
 */
export async function saveReleases(titleId: string, releases: NormalizedRelease[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // First, because it makes a second refresh of the same title wait for this one.
    await tx.title.update({ where: { id: titleId }, data: { releasesCheckedAt: new Date() } });
    const first = releases.length > 0 ? Math.min(...releases.map(({ season }) => season)) : 0;
    await tx.release.deleteMany({ where: { titleId, season: { gte: first } } });
    await tx.release.createMany({
      data: releases.map((release) => ({
        ...release,
        titleId,
        airsOn: new Date(release.airsOn),
      })),
    });
  });
}

/**
 * Asks the catalogue when a title comes out, and saves the answer. Throws if the catalogue has none:
 * what was saved before stays.
 */
export async function refreshReleases(
  title: Pick<Title, "id" | "externalSource" | "externalId" | "type">,
): Promise<void> {
  const releases = await metadataService.getReleases(
    title.externalSource as ExternalSource,
    title.externalId,
    title.type,
  );
  await saveReleases(title.id, releases);
}
