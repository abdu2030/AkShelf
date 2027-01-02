import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";
import { metadataService } from "@/lib/metadata";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { readLibraryTags } from "@/lib/tags/title-tags";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    userTitle: { findMany: vi.fn() },
    userEpisode: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/tags/title-tags", () => ({ readLibraryTags: vi.fn() }));

const mockAuth = auth as unknown as {
  mockResolvedValue: (value: unknown) => void;
  mockRejectedValue: (error: Error) => void;
  mockResolvedValueOnce: (value: unknown) => void;
};

describe("GET /api/search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "user-1", email: "owner@example.com" } });
    vi.mocked(prisma.userTitle.findMany).mockResolvedValue([]);
    vi.mocked(prisma.userEpisode.findMany).mockResolvedValue([]);
    vi.mocked(readLibraryTags).mockResolvedValue([]);
  });

  it("rejects visitors without a session before calling the catalog providers", async () => {
    mockAuth.mockResolvedValue(null);
    const search = vi.spyOn(metadataService, "search");

    const response = await GET(new NextRequest("http://localhost:3000/api/search?q=Inception"));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(search).not.toHaveBeenCalled();
  });

  it("does not call a visitor signed out because the session cannot be checked", async () => {
    mockAuth.mockRejectedValue(new Error("The session could not be checked"));

    const response = await GET(new NextRequest("http://localhost:3000/api/search?q=Inception"));

    expect(response.status).toBe(503);
  });

  it("returns empty arrays when query length is less than 2", async () => {
    const req = new NextRequest("http://localhost:3000/api/search?q=a");
    const response = await GET(req);
    const data = await response.json();

    expect(data).toEqual({ onShelf: [], tags: [], results: [] });
    // Neither the browser nor a cache may keep what is on the shelf.
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("shows only catalog results, none marked as tracked, when the shelf is empty", async () => {
    vi.spyOn(metadataService, "search").mockResolvedValue({
      results: [
        {
          id: "tmdb:27205",
          externalSource: "tmdb",
          externalId: "27205",
          type: "MOVIE",
          title: "Inception",
          overview: "A thief who steals secrets through dreams.",
          year: 2010,
          posterUrl: "https://image.tmdb.org/t/p/w500/test.jpg",
          genres: ["Action"],
        },
      ],
      away: ["anilist"],
    });

    const response = await GET(new NextRequest("http://localhost:3000/api/search?q=Inception"));
    const data = await response.json();

    expect(data.onShelf).toEqual([]);
    expect(data.results).toHaveLength(1);
    expect(data.results[0]).toMatchObject({ isOnShelf: false, status: null, rating: null });
    expect(data.away).toEqual(["anilist"]);
  });

  it("reports a failure instead of offering tracked titles as new when the shelf cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const search = vi.spyOn(metadataService, "search").mockClear();
    vi.mocked(prisma.userTitle.findMany).mockRejectedValue(new Error("DB down"));

    const response = await GET(new NextRequest("http://localhost:3000/api/search?q=Inception"));

    expect(response.status).toBe(503);
    expect(search).not.toHaveBeenCalled();
  });

  it("applies the media type filter to titles on the shelf", async () => {
    vi.spyOn(metadataService, "search").mockResolvedValue({ results: [], away: [] });
    vi.mocked(prisma.userTitle.findMany).mockResolvedValue(
      (["ANIME", "MOVIE"] as const).map((type, i) => ({
        status: "WATCHED",
        rating: null,
        title: {
          id: `title-${i}`,
          externalSource: "tmdb",
          externalId: `${i}`,
          type,
          title: `Titan ${type}`,
          genres: [],
          seasons: [],
        },
      })) as unknown as never,
    );

    const response = await GET(
      new NextRequest("http://localhost:3000/api/search?q=Titan&type=ANIME"),
    );
    const data = await response.json();

    expect(data.onShelf.map((item: { title: string }) => item.title)).toEqual(["Titan ANIME"]);
  });

  it("finds notes and tags, after the titles that have the text in their name", async () => {
    vi.spyOn(metadataService, "search").mockResolvedValue({ results: [], away: [] });
    const entry = (title: string, more: object = {}, details: object = {}) => ({
      status: "WATCHED",
      rating: null,
      note: null,
      title: {
        id: title,
        externalSource: "tmdb",
        externalId: title,
        type: "MOVIE",
        title,
        genres: [],
        seasons: [],
        ...details,
      },
      ...more,
    });
    vi.mocked(prisma.userTitle.findMany).mockResolvedValue([
      entry("Overview", {}, { overview: "A cosy village" }),
      entry("Note", { note: "So\ncosy, with Anna" }),
      entry("Tagged"),
      entry("Other", { note: "Cold" }),
      entry("Cosy Dens"),
    ] as unknown as never);
    vi.mocked(readLibraryTags).mockResolvedValue([
      { name: "With Anna", color: "red", itemIds: ["db-Tagged"] },
      { name: "Not cosy", color: null, itemIds: ["db-Note", "db-Other"] },
      { name: "Cosy", color: "blue", itemIds: ["db-Tagged"] },
    ]);

    const search = async (q: string) =>
      (await GET(new NextRequest(`http://localhost:3000/api/search?q=${q}`))).json();
    const data = await search("cosy");

    expect(readLibraryTags).toHaveBeenCalledWith("user-1");
    expect(data.onShelf.map((item: { title: string }) => item.title)).toEqual([
      "Cosy Dens",
      "Note",
      "Tagged",
      "Other",
      "Overview",
    ]);
    expect(data.onShelf[1].noteMatch).toEqual({
      before: "So ",
      match: "cosy",
      after: ", with Anna",
    });
    expect(data.onShelf[2].tagMatches).toEqual(["Cosy"]);
    expect(data.tags).toEqual([
      { name: "Cosy", color: "blue", uses: 1 },
      { name: "Not cosy", color: null, uses: 2 },
    ]);
    // The shelf alone does not wait for the catalogues.
    vi.mocked(metadataService.search).mockClear();
    expect(await search("cosy&scope=shelf")).toEqual({ ...data, away: undefined });
    expect(metadataService.search).not.toHaveBeenCalled();
    // Nothing that can be seen is no reason to list every tag.
    expect((await search("%E2%80%8B%E2%80%8B")).tags).toEqual([]);
  });

  it("finds matching titles from PostgreSQL when user is authenticated", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-123", email: "test@example.com" },
      expires: "2099-01-01",
    });

    vi.mocked(prisma.userTitle.findMany).mockResolvedValueOnce([
      {
        id: "ut-1",
        userId: "user-123",
        titleId: "title-1",
        status: "WATCHING",
        rating: 8.5,
        title: {
          id: "title-1",
          externalSource: "tmdb",
          externalId: "1399",
          type: "TV",
          title: "Game of Thrones",
          overview: "Seven noble families fight for control.",
          year: 2011,
          posterUrl: "https://image.tmdb.org/t/p/w500/got.jpg",
          backdropUrl: null,
          genres: ["Drama", "Fantasy"],
          seasons: [
            {
              id: "s-1",
              seasonNumber: 1,
              episodeCount: 10,
              episodes: [
                { id: "ep-1", episodeNumber: 1 },
                { id: "ep-2", episodeNumber: 2 },
                { id: "ep-3", episodeNumber: 3 },
              ],
            },
          ],
        },
      },
    ] as unknown as never);

    vi.mocked(prisma.userEpisode.findMany).mockResolvedValueOnce([
      { episodeId: "ep-1" },
      { episodeId: "ep-2" },
    ] as unknown as never);

    const req = new NextRequest("http://localhost:3000/api/search?q=Thrones");
    const response = await GET(req);
    const data = await response.json();

    expect(data.onShelf.length).toBe(1);
    expect(data.onShelf[0].title).toBe("Game of Thrones");
    expect(data.onShelf[0].isOnShelf).toBe(true);
    expect(data.onShelf[0].status).toBe("WATCHING");
    expect(data.onShelf[0].rating).toBe(8.5);
    expect(data.onShelf[0].season).toBe(1);
    expect(data.onShelf[0].episode).toBe(3);
    expect(data.onShelf[0].currentEpisode).toBe(2);
  });
});
