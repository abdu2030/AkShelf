import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureEpisodeRecord,
  EpisodeInput,
  getPersistedEpisodesForSeason,
  getPersistedEpisodesForTitleAndSeason,
  persistSeasonEpisodes,
  persistTitleSeasonEpisodes,
} from "./storage";
import { prisma } from "@/lib/db";

vi.mock("@/lib/db", () => {
  const mockPrisma = {
    season: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    episode: {
      upsert: vi.fn(),
      createMany: vi.fn(),
      findMany: vi.fn(),
    },
    $executeRaw: vi.fn(),
  };
  return { prisma: mockPrisma };
});

describe("Episode Storage Module (Day 31)", () => {
  const mockSeasonId = "season-db-123";
  const mockTitleId = "title-db-456";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("persistSeasonEpisodes", () => {
    /** The details that are sent to the database, which has no stand-in for the SQL itself. */
    const sentDetails = () => JSON.parse(vi.mocked(prisma.$executeRaw).mock.calls[0][1]);
    const addedNumbers = () =>
      [vi.mocked(prisma.episode.createMany).mock.calls[0][0]?.data]
        .flat()
        .map((episode) => episode?.episodeNumber);

    const mockEpisodes: EpisodeInput[] = [
      {
        episodeNumber: 1,
        name: "Winter Is Coming",
        airDate: "2011-04-17",
        runtime: 62,
        externalId: "ep-tmdb-1",
      },
      {
        episodeNumber: 2,
        name: "The Kingsroad",
        airDate: "2011-04-24",
        runtime: 56,
        externalId: "ep-tmdb-2",
      },
      {
        episodeNumber: 3,
        name: "Lord Snow",
        airDate: "2011-05-01",
        runtime: 58,
        externalId: "ep-tmdb-3",
      },
    ];

    it("returns empty array when episodes array is empty", async () => {
      const result = await persistSeasonEpisodes(prisma, mockSeasonId, []);
      expect(result).toEqual([]);
      expect(prisma.episode.createMany).not.toHaveBeenCalled();
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it("adds missing episodes and saves the details of all, in one query each", async () => {
      const saved = [{ id: "ep-1" }, { id: "ep-2" }, { id: "ep-3" }];
      vi.mocked(prisma.episode.findMany).mockResolvedValueOnce(saved as never);
      expect(await persistSeasonEpisodes(prisma, mockSeasonId, mockEpisodes)).toEqual(saved);

      // Episodes that exist are left alone here: deleting them would delete the watch dates.
      expect(prisma.episode.createMany).toHaveBeenCalledExactlyOnceWith({
        data: [1, 2, 3].map((episodeNumber) => ({
          seasonId: mockSeasonId,
          episodeNumber,
          name: `Episode ${episodeNumber}`,
        })),
        skipDuplicates: true,
      });
      expect(prisma.$executeRaw).toHaveBeenCalledOnce();
      expect(vi.mocked(prisma.$executeRaw).mock.calls[0][2]).toBe(mockSeasonId);
      expect(sentDetails()).toEqual(mockEpisodes);
    });

    it("supports selective episode persistence (persists only specified episode numbers)", async () => {
      await persistSeasonEpisodes(prisma, mockSeasonId, mockEpisodes, {
        selectiveEpisodeNumbers: [2],
      });
      expect(addedNumbers()).toEqual([2]);
      expect(sentDetails()).toEqual([mockEpisodes[1]]);
    });

    it("names an episode without a name, and sends only the details that are known", async () => {
      await persistSeasonEpisodes(prisma, mockSeasonId, [
        { episodeNumber: 5 },
        { episodeNumber: 6, name: " ", airDate: null },
      ]);
      // `null` deletes an air date, and one that is left out keeps it.
      expect(sentDetails()).toEqual([
        { episodeNumber: 5, name: "Episode 5" },
        { episodeNumber: 6, name: "Episode 6", airDate: null },
      ]);
    });

    it("updates season episodeCount when updateSeasonCount option is true", async () => {
      await persistSeasonEpisodes(prisma, mockSeasonId, mockEpisodes, {
        updateSeasonCount: true,
      });

      expect(prisma.season.update).toHaveBeenCalledWith({
        where: { id: mockSeasonId },
        data: { episodeCount: 3 },
      });
    });
  });

  describe("getPersistedEpisodesForSeason", () => {
    it("fetches episodes ordered by episodeNumber ascending", async () => {
      const mockDbEpisodes = [
        {
          id: "ep-1",
          seasonId: mockSeasonId,
          episodeNumber: 1,
          name: "Ep 1",
          airDate: null,
          runtime: null,
          externalId: null,
          createdAt: new Date(),
        },
        {
          id: "ep-2",
          seasonId: mockSeasonId,
          episodeNumber: 2,
          name: "Ep 2",
          airDate: null,
          runtime: null,
          externalId: null,
          createdAt: new Date(),
        },
      ];

      vi.mocked(prisma.episode.findMany).mockResolvedValueOnce(
        mockDbEpisodes as unknown as Awaited<ReturnType<typeof prisma.episode.findMany>>,
      );

      const result = await getPersistedEpisodesForSeason(mockSeasonId);

      expect(result).toEqual(mockDbEpisodes);
      expect(prisma.episode.findMany).toHaveBeenCalledWith({
        where: { seasonId: mockSeasonId },
        orderBy: { episodeNumber: "asc" },
      });
    });
  });

  describe("getPersistedEpisodesForTitleAndSeason", () => {
    it("returns empty array when season is not found", async () => {
      vi.mocked(prisma.season.findUnique).mockResolvedValueOnce(null);

      const result = await getPersistedEpisodesForTitleAndSeason(mockTitleId, 1);
      expect(result).toEqual([]);
      expect(prisma.episode.findMany).not.toHaveBeenCalled();
    });

    it("retrieves episodes when season exists", async () => {
      vi.mocked(prisma.season.findUnique).mockResolvedValueOnce({
        id: "season-found-id",
      } as unknown as never);

      const mockDbEpisodes = [
        {
          id: "ep-1",
          seasonId: "season-found-id",
          episodeNumber: 1,
          name: "Ep 1",
          airDate: null,
          runtime: null,
          externalId: null,
          createdAt: new Date(),
        },
      ];

      vi.mocked(prisma.episode.findMany).mockResolvedValueOnce(
        mockDbEpisodes as unknown as Awaited<ReturnType<typeof prisma.episode.findMany>>,
      );

      const result = await getPersistedEpisodesForTitleAndSeason(mockTitleId, 1);
      expect(result).toEqual(mockDbEpisodes);
      expect(prisma.episode.findMany).toHaveBeenCalledWith({
        where: { seasonId: "season-found-id" },
        orderBy: { episodeNumber: "asc" },
      });
    });
  });

  describe("ensureEpisodeRecord", () => {
    it("upserts a single episode record", async () => {
      vi.mocked(prisma.episode.upsert).mockResolvedValueOnce({
        id: "ep-10",
        seasonId: mockSeasonId,
        episodeNumber: 10,
        name: "Fire and Blood",
        airDate: "2011-06-19",
        runtime: 53,
        externalId: "ext-10",
        createdAt: new Date(),
      } as unknown as never);

      const episode = await ensureEpisodeRecord(prisma, mockSeasonId, 10, {
        name: "Fire and Blood",
        airDate: "2011-06-19",
        runtime: 53,
        externalId: "ext-10",
      });

      expect(episode.episodeNumber).toBe(10);
      expect(episode.name).toBe("Fire and Blood");
      expect(prisma.episode.upsert).toHaveBeenCalledWith({
        where: {
          seasonId_episodeNumber: {
            seasonId: mockSeasonId,
            episodeNumber: 10,
          },
        },
        create: {
          seasonId: mockSeasonId,
          episodeNumber: 10,
          name: "Fire and Blood",
          airDate: "2011-06-19",
          runtime: 53,
          externalId: "ext-10",
        },
        update: {
          name: "Fire and Blood",
          airDate: "2011-06-19",
          runtime: 53,
          externalId: "ext-10",
        },
      });
    });
  });

  describe("persistTitleSeasonEpisodes", () => {
    it("ensures season exists and persists episodes in a composite flow", async () => {
      vi.mocked(prisma.season.upsert).mockResolvedValueOnce({
        id: "s-created",
        titleId: mockTitleId,
        seasonNumber: 1,
        name: "Season 1",
        episodeCount: 1,
        createdAt: new Date(),
      } as unknown as never);

      vi.mocked(prisma.episode.findMany).mockResolvedValueOnce([{ id: "ep-1" }] as never);

      const result = await persistTitleSeasonEpisodes(prisma, mockTitleId, 1, [
        { episodeNumber: 1, name: "Pilot", airDate: "2008-01-20", runtime: 58 },
      ]);

      expect(result.season.id).toBe("s-created");
      expect(result.episodes).toHaveLength(1);
      expect(prisma.season.upsert).toHaveBeenCalled();
      expect(prisma.episode.createMany).toHaveBeenCalled();
    });
  });
});
