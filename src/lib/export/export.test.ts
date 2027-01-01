import { describe, expect, it, vi, beforeEach } from "vitest";
import { escapeCsv, generateJsonExport, generateCsvExport } from "./export-service";
import { readBackupFile } from "./backup-file";
import { prisma } from "@/lib/db";

vi.mock("@/lib/db", () => {
  const prisma = {
    user: { findUnique: vi.fn() },
    userTitle: { findMany: vi.fn() },
    userEpisode: { findMany: vi.fn() },
    watchHistory: { findMany: vi.fn() },
    title: { findMany: vi.fn() },
    tag: { findMany: vi.fn(async () => [] as unknown[]) },
    watch: { findMany: vi.fn(async () => [] as unknown[]) },
    $transaction: vi.fn((read: (tx: unknown) => unknown) => read(prisma)),
  };
  return { prisma };
});

/** One title with everything that version 2 added. */
function mockTagsAndRewatches(titleId: string) {
  const createdAt = new Date("2026-10-03");
  vi.mocked(prisma.tag.findMany).mockResolvedValueOnce([
    { name: "Rainy day", color: "blue", createdAt, titles: [{ titleId }] },
    { name: "Cosy", color: "no such colour", createdAt, titles: [{ titleId }, { titleId: "x" }] },
  ] as unknown as never);
  vi.mocked(prisma.watch.findMany).mockResolvedValueOnce([
    { titleId, watchedAt: new Date("2026-11-01"), rating: 9, createdAt },
    { titleId, watchedAt: null, rating: null, createdAt },
  ] as unknown as never);
}

describe("Day 48 - Data Safety & Export Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("escapeCsv (RFC 4180)", () => {
    it("handles null, undefined and basic values cleanly", () => {
      expect(escapeCsv(null)).toBe("");
      expect(escapeCsv(undefined)).toBe("");
      expect(escapeCsv(123)).toBe("123");
      expect(escapeCsv("NormalTitle")).toBe("NormalTitle");
    });

    it("wraps strings containing commas in quotes", () => {
      expect(escapeCsv("Spirited Away, The Movie")).toBe('"Spirited Away, The Movie"');
    });

    it("escapes embedded double quotes by doubling them", () => {
      expect(escapeCsv('Ghost in the "Shell"')).toBe('"Ghost in the ""Shell"""');
    });

    it("neutralizes text that a spreadsheet would run as a formula", () => {
      expect(escapeCsv("=1+1")).toBe("'=1+1");
      expect(escapeCsv('=HYPERLINK("http://evil.test","x")')).toBe(
        `"'=HYPERLINK(""http://evil.test"",""x"")"`,
      );
      expect(escapeCsv("@SUM(A1)")).toBe("'@SUM(A1)");
      expect(escapeCsv(-5)).toBe("-5");
    });

    it("wraps multiline text in quotes", () => {
      expect(escapeCsv("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
    });
  });

  describe("generateJsonExport", () => {
    it("throws an error when user is not found in database", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null);

      await expect(generateJsonExport("unknown-user")).rejects.toThrow(
        "User with ID unknown-user not found.",
      );
    });

    it("returns a compliant backup payload for valid user", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-123",
        email: "owner@akshelf.local",
      } as unknown as never);

      vi.mocked(prisma.userTitle.findMany).mockResolvedValueOnce([
        {
          id: "ut-1",
          userId: "user-123",
          titleId: "t-1",
          status: "WATCHED",
          rating: 9.0,
          note: "Watch with subtitles\n<script>",
          startedAt: new Date("2026-10-01"),
          watchedAt: new Date("2026-10-02"),
          createdAt: new Date("2026-10-01"),
          updatedAt: new Date("2026-10-02"),
          title: {
            title: "Frieren",
            type: "ANIME",
            year: 2023,
            overview: "An elf journey",
            posterUrl: "https://example.com/poster.jpg",
            backdropUrl: null,
            genres: ["Fantasy"],
            externalSource: "anilist",
            externalId: "154587",
            seasons: [{ seasonNumber: 1, name: "Season 1", episodeCount: 28 }],
          },
        },
      ] as unknown as never);
      mockTagsAndRewatches("t-1");
      vi.mocked(prisma.title.findMany).mockResolvedValueOnce([
        {
          title: "Removed Show",
          type: "TV",
          genres: [],
          externalSource: "tmdb",
          externalId: "1",
          seasons: [],
        },
      ] as unknown as never);

      vi.mocked(prisma.userEpisode.findMany).mockResolvedValueOnce([
        {
          id: "ue-1",
          userId: "user-123",
          episodeId: "ep-1",
          watchedAt: new Date("2026-10-02"),
          episode: {
            episodeNumber: 1,
            name: "The Journey's End",
            season: {
              seasonNumber: 1,
              title: {
                title: "Frieren",
                externalSource: "anilist",
                externalId: "154587",
              },
            },
          },
        },
      ] as unknown as never);

      vi.mocked(prisma.watchHistory.findMany).mockResolvedValueOnce([
        {
          id: "wh-1",
          action: "EPISODE_WATCHED",
          occurredAt: new Date("2026-10-02"),
          title: {
            title: "Frieren",
            externalSource: "anilist",
            externalId: "154587",
          },
          episode: {
            episodeNumber: 1,
            season: { seasonNumber: 1 },
          },
        },
      ] as unknown as never);

      const result = await generateJsonExport("user-123");

      expect(result.app).toBe("AkShelf");
      expect(result.schemaVersion).toBe(2);
      expect(result.version).toBe("2.0.0");
      expect(result.stats).toMatchObject({ totalNotes: 1, totalTags: 2, totalRewatches: 2 });
      expect(result.titles[0]).toMatchObject({
        note: "Watch with subtitles\n<script>",
        tags: ["Cosy", "Rainy day"],
        rewatches: [
          { watchedAt: "2026-11-01T00:00:00.000Z", rating: 9 },
          { watchedAt: null, rating: null },
        ],
      });
      expect(result.tags.map(({ name, color }) => [name, color])).toEqual([
        ["Cosy", null],
        ["Rainy day", "blue"],
      ]);
      expect(result.user.email).toBe("owner@akshelf.local");
      expect(result.stats.totalTitles).toBe(1);
      expect(result.stats.totalEpisodes).toBe(1);
      expect(result.stats.totalHistory).toBe(1);
      expect(result.titles[0].title).toBe("Frieren");
      expect(result.titles[0].rating).toBe(9.0);
      expect(result.episodes[0].episodeNumber).toBe(1);
      expect(result.history[0].action).toBe("EPISODE_WATCHED");
      // Without the totals a restored show looks finished, and without its title history is lost.
      expect(result.titles[0].seasons).toEqual([
        { seasonNumber: 1, name: "Season 1", episodeCount: 28 },
      ]);
      expect(result.otherTitles[0].title).toBe("Removed Show");
      expect(readBackupFile(JSON.stringify(result))).toEqual({ ok: true, data: result });
      // Otherwise a change during the download would be in the file by half.
      expect(vi.mocked(prisma.$transaction).mock.calls[0][1]).toMatchObject({
        isolationLevel: "RepeatableRead",
      });
    });
  });

  describe("generateCsvExport", () => {
    it("generates correct CSV headers and escaped content rows", async () => {
      vi.mocked(prisma.userTitle.findMany).mockResolvedValueOnce([
        {
          titleId: "t-1",
          note: '=1+1, "really"\nsecond line',
          status: "WATCHED",
          rating: 8.5,
          startedAt: new Date("2026-10-10"),
          watchedAt: new Date("2026-10-12"),
          createdAt: new Date("2026-10-10"),
          title: {
            title: "Everything Everywhere, All at Once",
            type: "MOVIE",
            year: 2022,
            externalSource: "tmdb",
            externalId: "545611",
          },
        },
      ] as unknown as never);

      mockTagsAndRewatches("t-1");

      const csv = await generateCsvExport("user-123");
      const lines = csv.split("\r\n");

      expect(lines[0]).toBe(
        "Title,Type,Status,Rating,StartedAt,WatchedAt,ReleaseYear,ExternalSource,ExternalId,AddedAt,Tags,Rewatches,Note",
      );
      expect(lines[1]).toContain('"Everything Everywhere, All at Once",MOVIE,WATCHED,8.5');
      expect(lines[1]).toContain("2026-10-10");
      expect(lines[1]).toContain("tmdb,545611");
      expect(lines[1]).toContain(
        `,Cosy; Rainy day,2026-11-01; unknown date,"'=1+1, ""really""\nsecond line"`,
      );
    });
  });
});
