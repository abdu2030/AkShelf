import { MediaType, WatchStatus } from "@prisma/client";
import { demoTitles } from "../src/lib/data/demo-titles";
import { prisma } from "../src/lib/db";

async function withRetry<T>(operation: () => Promise<T>, retries = 5, delayMs = 2500): Promise<T> {
  let lastError: unknown;
  for (let i = 1; i <= retries; i++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (i < retries) {
        console.warn(
          `⚠️ Database connection attempt ${i} failed. Retrying in ${delayMs / 1000}s...`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

/** Made-up dates for the calendar and for what is out now. They are counted from today. */
const sampleReleases: Record<
  string,
  { season: number; episode: number; inDays: number; at?: string }[]
> = {
  Severance: [
    { season: 3, episode: 1, inDays: 4 },
    { season: 3, episode: 2, inDays: 4 },
    { season: 3, episode: 3, inDays: 11 },
    // Never in the month of today
    { season: 3, episode: 4, inDays: 40 },
  ],
  // Half past one at night in Tokyo, which is still the day before in most other places
  "Jujutsu Kaisen": [
    { season: 1, episode: 25, inDays: 2, at: "16:30" },
    { season: 1, episode: 26, inDays: 9, at: "16:30" },
  ],
  // Watched up to the sixth episode
  Shōgun: [
    { season: 1, episode: 7, inDays: -8 },
    { season: 1, episode: 8, inDays: -1 },
    { season: 1, episode: 9, inDays: 6 },
  ],
  // Finished, with a new season
  Arcane: [
    { season: 2, episode: 1, inDays: -2 },
    { season: 2, episode: 2, inDays: -2 },
    { season: 2, episode: 3, inDays: -2 },
    { season: 2, episode: 4, inDays: 5 },
  ],
  "Demon Slayer: Kimetsu no Yaiba": [{ season: 1, episode: 1, inDays: -3, at: "14:15" }],
};

function getReleases(titleId: string, title: string) {
  return (sampleReleases[title] ?? []).map(({ season, episode, inDays, at }) => {
    const day = new Date(Date.now() + inDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return {
      titleId,
      season,
      episode,
      airsOn: new Date(day),
      airsAt: at ? new Date(`${day}T${at}:00Z`) : null,
    };
  });
}

async function seed() {
  const isCleanMode =
    process.env.SEED_MODE === "clean" ||
    process.argv.includes("--clean") ||
    process.env.NODE_ENV === "production";

  const ownerEmail = (process.env.OWNER_EMAIL || "owner@akshelf.local").toLowerCase().trim();
  const ownerName = process.env.OWNER_NAME || "AkShelf Owner";

  if (isCleanMode) {
    console.log("🌱 Running clean production seed (Owner provisioning only)...");
    const ownerUser = await withRetry(() =>
      prisma.user.upsert({
        where: { email: ownerEmail },
        update: { name: ownerName },
        create: {
          email: ownerEmail,
          name: ownerName,
        },
      }),
    );

    console.log(`👤 Verified owner user: ${ownerUser.email} (${ownerUser.id})`);
    console.log(`🛡️ Clean seed mode active: 0 dummy titles inserted.`);
    console.log(`✨ Database is ready for production use.`);
    return;
  }

  console.log("🌱 Seeding expanded demo database records (Development Mode)...");

  // 1. Create or upsert demo owner user
  const demoUser = await withRetry(() =>
    prisma.user.upsert({
      where: { email: ownerEmail },
      update: {},
      create: {
        email: ownerEmail,
        name: ownerName,
      },
    }),
  );

  console.log(`👤 Verified owner user: ${demoUser.email} (${demoUser.id})`);

  let titlesCount = 0;
  let seasonsCount = 0;
  let episodesCount = 0;
  let userEpisodesCount = 0;

  // 2. Seed all realistic titles
  for (const item of demoTitles) {
    const titleRecord = await prisma.title.upsert({
      where: {
        externalSource_externalId: {
          externalSource: item.externalSource,
          externalId: item.externalId,
        },
      },
      update: {
        title: item.title,
        type: item.type as MediaType,
        year: item.year,
        overview: item.overview,
        posterUrl: item.posterUrl,
        backdropUrl: item.backdropUrl ?? null,
        genres: item.genres,
        runtime: item.runtime ?? null,
      },
      create: {
        externalSource: item.externalSource,
        externalId: item.externalId,
        title: item.title,
        type: item.type as MediaType,
        year: item.year,
        overview: item.overview,
        posterUrl: item.posterUrl,
        backdropUrl: item.backdropUrl ?? null,
        genres: item.genres,
        runtime: item.runtime ?? null,
        createdAt: new Date(item.addedAt),
      },
    });

    titlesCount++;

    // Seed seasons and episodes if available
    if (item.seasons && item.seasons.length > 0) {
      for (const season of item.seasons) {
        const seasonRecord = await prisma.season.upsert({
          where: {
            titleId_seasonNumber: {
              titleId: titleRecord.id,
              seasonNumber: season.seasonNumber,
            },
          },
          update: {
            name: season.name,
            episodeCount: season.episodeCount,
          },
          create: {
            titleId: titleRecord.id,
            seasonNumber: season.seasonNumber,
            name: season.name,
            episodeCount: season.episodeCount,
          },
        });

        seasonsCount++;

        for (const ep of season.episodes) {
          const episodeRecord = await prisma.episode.upsert({
            where: {
              seasonId_episodeNumber: {
                seasonId: seasonRecord.id,
                episodeNumber: ep.episodeNumber,
              },
            },
            update: {
              name: ep.name,
              runtime: ep.runtime ?? null,
            },
            create: {
              seasonId: seasonRecord.id,
              episodeNumber: ep.episodeNumber,
              name: ep.name,
              runtime: ep.runtime ?? null,
            },
          });

          episodesCount++;

          // Track episode completion if watched
          const isEpWatched =
            item.status === "WATCHED" ||
            (item.currentEpisode !== undefined && ep.episodeNumber <= item.currentEpisode);

          if (isEpWatched) {
            await prisma.userEpisode.upsert({
              where: {
                userId_episodeId: {
                  userId: demoUser.id,
                  episodeId: episodeRecord.id,
                },
              },
              update: {},
              create: {
                userId: demoUser.id,
                episodeId: episodeRecord.id,
                watchedAt: new Date(item.watchedAt ?? item.startedAt ?? item.addedAt),
              },
            });

            userEpisodesCount++;
          }
        }
      }
    }

    await prisma.release.deleteMany({ where: { titleId: titleRecord.id } });
    await prisma.release.createMany({ data: getReleases(titleRecord.id, item.title) });

    // Upsert UserTitle relationship
    await prisma.userTitle.upsert({
      where: {
        userId_titleId: {
          userId: demoUser.id,
          titleId: titleRecord.id,
        },
      },
      update: {
        status: item.status as WatchStatus,
        rating: item.rating ?? null,
        startedAt: item.startedAt ? new Date(item.startedAt) : null,
        watchedAt: item.watchedAt ? new Date(item.watchedAt) : null,
      },
      create: {
        userId: demoUser.id,
        titleId: titleRecord.id,
        status: item.status as WatchStatus,
        rating: item.rating ?? null,
        startedAt: item.startedAt ? new Date(item.startedAt) : null,
        watchedAt: item.watchedAt ? new Date(item.watchedAt) : null,
        createdAt: new Date(item.addedAt),
      },
    });

    // Seed initial watch history action if not already recorded
    const existingHistory = await prisma.watchHistory.findFirst({
      where: {
        userId: demoUser.id,
        titleId: titleRecord.id,
      },
    });

    if (!existingHistory) {
      await prisma.watchHistory.create({
        data: {
          userId: demoUser.id,
          titleId: titleRecord.id,
          action: `added_as_${item.status.toLowerCase()}`,
          occurredAt: new Date(item.addedAt),
        },
      });
    }
  }

  const movieCount = demoTitles.filter((t) => t.type === "MOVIE").length;
  const tvCount = demoTitles.filter((t) => t.type === "TV").length;
  const animeCount = demoTitles.filter((t) => t.type === "ANIME").length;

  console.log(`✅ Database seeding completed successfully!`);
  console.log(`📊 Seed Summary:`);
  console.log(
    `   - Total Titles: ${titlesCount} (${movieCount} Movies, ${tvCount} TV Shows, ${animeCount} Anime)`,
  );
  console.log(`   - Seasons Created: ${seasonsCount}`);
  console.log(`   - Episodes Created: ${episodesCount}`);
  console.log(`   - User Episode Progress Records: ${userEpisodesCount}`);
}

seed()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
