import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { metadataService } from "@/lib/metadata/service";
import type { TitleUpdate } from "@/lib/metadata/types";
import { refreshReleases } from "./storage";

vi.mock("@/lib/db", () => {
  const client = {
    title: { update: vi.fn() },
    release: { deleteMany: vi.fn(), createMany: vi.fn() },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  };
  return {
    prisma: {
      ...client,
      $transaction: vi.fn((run: (tx: typeof client) => Promise<void>) => run(client)),
    },
  };
});

const title = { id: "t1", externalSource: "anilist", externalId: "21", type: "ANIME" } as const;
const answer = (changes: Partial<TitleUpdate>) =>
  vi
    .spyOn(metadataService, "getUpdate")
    .mockResolvedValue({ releases: [], runtime: null, isFilm: null, episodes: [], ...changes });

describe("refreshReleases", () => {
  beforeEach(() => vi.clearAllMocks());

  it("replaces what is saved, and stores a date without a time without a time", async () => {
    const airsAt = new Date("2027-01-01T23:30:00.000Z");
    const ask = answer({
      releases: [
        { season: 1, episode: 1, airsOn: "2027-01-01", airsAt },
        { season: 1, episode: 2, airsOn: "2027-01-08", airsAt: null },
      ],
    });
    await refreshReleases(title);

    expect(ask).toHaveBeenCalledExactlyOnceWith("anilist", "21", "ANIME", []);
    expect(prisma.release.deleteMany).toHaveBeenCalledWith({
      where: { titleId: "t1", season: { gte: 1 } },
    });
    expect(prisma.release.createMany).toHaveBeenCalledWith({
      data: [
        { titleId: "t1", season: 1, episode: 1, airsOn: new Date("2027-01-01"), airsAt },
        { titleId: "t1", season: 1, episode: 2, airsOn: new Date("2027-01-08"), airsAt: null },
      ],
    });
  });

  it("keeps the dates of the seasons before the ones that the catalogue tells about", async () => {
    answer({
      releases: [
        { season: 4, episode: 1, airsOn: "2027-05-01", airsAt: null },
        { season: 3, episode: 8, airsOn: "2026-12-30", airsAt: null },
      ],
    });
    await refreshReleases(title);
    expect(prisma.release.deleteMany).toHaveBeenCalledWith({
      where: { titleId: "t1", season: { gte: 3 } },
    });
  });

  it("remembers that a title was checked, also if nothing is announced", async () => {
    answer({});
    await refreshReleases(title);
    expect(prisma.release.deleteMany).toHaveBeenCalledWith({
      where: { titleId: "t1", season: { gte: 0 } },
    });
    expect(prisma.title.update).toHaveBeenCalledWith({
      where: { id: "t1" },
      // No length in the answer does not mean that the saved one is wrong.
      data: { releasesCheckedAt: expect.any(Date) },
    });
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it("saves how long an anime is, and whether it is a film", async () => {
    answer({ runtime: 24, isFilm: false });
    await refreshReleases(title);
    expect(prisma.title.update).toHaveBeenCalledWith({
      where: { id: "t1" },
      data: { releasesCheckedAt: expect.any(Date), runtime: 24, isFilm: false },
    });
  });

  it("asks for the seasons of a series with watched episodes of unknown length", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([
      { seasonNumber: 3 },
      { seasonNumber: 1 },
    ] as never);
    const ask = answer({ episodes: [{ season: 3, episode: 1, runtime: 52 }] });
    await refreshReleases({ ...title, externalSource: "tmdb", type: "TV" });
    expect(ask).toHaveBeenCalledExactlyOnceWith("tmdb", "21", "TV", [3, 1]);
    expect(prisma.$executeRaw).toHaveBeenCalledOnce();
  });

  it("keeps what is saved if the catalogue does not answer", async () => {
    vi.spyOn(metadataService, "getUpdate").mockRejectedValue(new Error("offline"));
    await expect(refreshReleases(title)).rejects.toThrow("offline");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
