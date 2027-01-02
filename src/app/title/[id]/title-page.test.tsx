import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="app-shell">{children}</div>
  ),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect ${path}`);
  }),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    title: {
      findUnique: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({}),
    },
    season: { upsert: vi.fn() },
    userEpisode: { findMany: vi.fn() },
    watch: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { metadataService } from "@/lib/metadata/service";
import { demoTitles } from "@/lib/data/demo-titles";
import TitleDetailPage from "./page";

/** A sample title as the catalog returns it, without anyone's status or rating. */
function catalogTitle(externalId: string) {
  const sample = demoTitles.find((t) => t.externalId === externalId)!;
  return {
    ...sample,
    id: `${sample.externalSource}:${externalId}`,
    status: sample.statusText,
    rating: undefined,
  } as unknown as Awaited<ReturnType<typeof metadataService.getTitleDetails>>;
}

const mockAuth = auth as unknown as { mockResolvedValue: (value: unknown) => void };

describe("TitleDetailPage Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "owner" } });
    vi.mocked(prisma.title.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.userEpisode.findMany).mockResolvedValue([]);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([]);
    vi.mocked(prisma.watch.findMany).mockResolvedValue([]);
    // No catalog unless a test supplies one.
    vi.spyOn(metadataService, "getTitleDetails").mockRejectedValue(new Error("offline"));
    vi.spyOn(metadataService, "getTvSeason").mockRejectedValue(new Error("offline"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("sends visitors without a session to sign in before reading anything", async () => {
    mockAuth.mockResolvedValue(null);

    await expect(
      TitleDetailPage({ params: Promise.resolve({ id: "tmdb-27205" }) }),
    ).rejects.toThrow("redirect /login");
    expect(prisma.title.findUnique).not.toHaveBeenCalled();
    expect(metadataService.getTitleDetails).not.toHaveBeenCalled();
  });

  it.each([
    ["27205", {}, { runtime: 148, isFilm: null }],
    [
      "16498",
      { runtime: 24, seasons: [{ seasonNumber: 1, episodeCount: 25 }] },
      { runtime: 24, isFilm: false },
    ],
    ["16498", { runtime: 106, seasons: undefined }, { runtime: 106, isFilm: true }],
  ])("saves the length of a title on the shelf once: %s %o", async (id, changes, saved) => {
    const details = { ...catalogTitle(id), seasons: undefined, ...changes };
    const onShelf = { ...catalogTitle(id), id: "t1", seasons: [], userTitles: [] };
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue(details as never);
    const open = (entry: object) => {
      vi.mocked(prisma.title.findUnique).mockResolvedValue({
        ...onShelf,
        backdropUrl: "https://image.tmdb.org/t/p/original/x.jpg",
        ...entry,
      } as never);
      return TitleDetailPage({ params: Promise.resolve({ id: "db-t1" }) });
    };
    await open({ runtime: null, isFilm: null });
    expect(prisma.title.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "t1" },
      data: expect.objectContaining(saved),
    });
    await open(saved);
    expect(prisma.title.update).toHaveBeenCalledOnce();
  });

  it("does not show a title from the sample data as tracked when it is not on the shelf", async () => {
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue(catalogTitle("27205"));

    const html = renderToStaticMarkup(
      await TitleDetailPage({ params: Promise.resolve({ id: "tmdb-27205" }) }),
    );

    expect(html).toContain("Inception");
    expect(html).toContain("Not on your shelf yet");
    expect(html).not.toContain("9.5/10");
  });

  it("fails when the shelf cannot be read, instead of showing a tracked title as untracked", async () => {
    vi.mocked(prisma.title.findUnique).mockRejectedValue(new Error("Query failed"));
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue(catalogTitle("27205"));

    for (const id of ["tmdb-27205", "db-inception"]) {
      await expect(TitleDetailPage({ params: Promise.resolve({ id }) })).rejects.toThrow(
        "Query failed",
      );
    }
  });

  it("shows the note of a title on the shelf, with or without the catalog", async () => {
    vi.mocked(prisma.title.findUnique).mockResolvedValue({
      ...catalogTitle("27205"),
      id: "inception",
      seasons: [],
      userTitles: [{ status: "WATCHED", note: "The <b>spinning</b> top" }],
    } as never);
    const render = async () =>
      renderToStaticMarkup(
        await TitleDetailPage({ params: Promise.resolve({ id: "tmdb-27205" }) }),
      );

    expect(await render()).toContain("The &lt;b&gt;spinning&lt;/b&gt; top</textarea>");
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue(catalogTitle("27205"));
    expect(await render()).toContain("The &lt;b&gt;spinning&lt;/b&gt; top</textarea>");
  });

  it("shows the tags of a title on the shelf", async () => {
    vi.mocked(prisma.title.findUnique).mockResolvedValue({
      ...catalogTitle("27205"),
      id: "inception",
      seasons: [],
      userTitles: [{ status: "WATCHED" }],
    } as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([
      { name: "Dreams", color: "purple", uses: 1, isOnTitle: true },
      { name: "Heist", color: "not a colour", uses: 3, isOnTitle: true },
    ]);
    const html = renderToStaticMarkup(
      await TitleDetailPage({ params: Promise.resolve({ id: "tmdb-27205" }) }),
    );
    expect(html).toMatch(/data-tag-color="purple"[^>]*>.*Dreams.*Remove tag Heist/);
    expect(html).not.toContain("not a colour");
  });

  it("shows when a title was watched, and only reads the rewatches of the owner", async () => {
    const withEntry = (entry: object) =>
      vi.mocked(prisma.title.findUnique).mockResolvedValue({
        ...catalogTitle("27205"),
        id: "inception",
        seasons: [],
        userTitles: [entry],
      } as never);
    const render = async () =>
      renderToStaticMarkup(
        await TitleDetailPage({ params: Promise.resolve({ id: "tmdb-27205" }) }),
      );

    withEntry({ status: "WATCHED", watchedAt: new Date("2024-05-03") });
    vi.mocked(prisma.watch.findMany).mockResolvedValue([
      { id: "again", watchedAt: new Date("2025-12-12"), rating: 9 },
    ] as never);
    expect(await render()).toMatch(/Watched 2 times.*First watch.*Dec 12, 2025/);
    expect(prisma.watch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isRewatch: true,
          userTitle: { userId: "owner", title: { externalSource: "tmdb", externalId: "27205" } },
        },
      }),
    );

    vi.mocked(prisma.watch.findMany).mockResolvedValue([]);
    withEntry({ status: "PLAN_TO_WATCH", watchedAt: null });
    expect(await render()).not.toContain("Log a rewatch");
    // Started again after it was finished
    withEntry({ status: "WATCHING", watchedAt: new Date("2024-05-03") });
    expect(await render()).toContain("Log a rewatch");
  });

  it("offers no note and no tags for a title that is not on the shelf", async () => {
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue(catalogTitle("27205"));
    const html = renderToStaticMarkup(
      await TitleDetailPage({ params: Promise.resolve({ id: "tmdb-27205" }) }),
    );
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Add a tag");
    expect(html).not.toContain("Log a rewatch");
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("reads only the signed-in owner's status and rating", async () => {
    await TitleDetailPage({ params: Promise.resolve({ id: "tmdb-27205" }) });

    expect(prisma.title.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({ userTitles: { where: { userId: "owner" } } }),
      }),
    );
  });

  it("keeps a partially watched series Watching and exposes every season, including an unloaded next season", async () => {
    const counts = [23, 22, 23, 22, 13];
    const seasons = counts.map((episodeCount, index) => ({
      seasonNumber: index + 1,
      name: `Season ${index + 1}`,
      episodeCount,
    }));
    const storedSeasons = seasons.slice(0, 2).map((s) => ({
      ...s,
      episodes: Array.from({ length: s.episodeCount }, (_, i) => ({
        id: `${s.seasonNumber}:${i + 1}`,
        episodeNumber: i + 1,
        name: `Episode ${i + 1}`,
      })),
    }));
    const record = {
      id: "series",
      externalSource: "tmdb",
      externalId: "1411",
      title: "Person of Interest",
      type: "TV",
      year: 2011,
      posterUrl: "/poster.jpg",
      backdropUrl: "/backdrop.jpg",
      overview: "A series",
      genres: [],
      seasons: storedSeasons,
      userTitles: [
        { id: "entry", status: "WATCHING", rating: 9, watchedAt: null, startedAt: null },
      ],
    };
    const authMock = auth as unknown as { mockResolvedValue: (value: unknown) => void };
    authMock.mockResolvedValue({ user: { id: "owner" } });
    vi.mocked(prisma.title.findUnique).mockResolvedValue(record as never);
    // Supply the episode read required by the real progress service.
    Object.assign(prisma, {
      userEpisode: {
        findMany: vi
          .fn()
          .mockResolvedValue(
            storedSeasons.flatMap((s) => s.episodes.map((ep) => ({ episodeId: ep.id }))),
          ),
      },
      season: { upsert: vi.fn() },
    });
    const details = vi
      .spyOn(metadataService, "getTitleDetails")
      .mockResolvedValue({ ...record, id: "tmdb:1411", totalEpisodes: 103, seasons } as never);
    const episodeDetails = vi
      .spyOn(metadataService, "getTvSeason")
      .mockImplementation(async (_id, number) => ({
        ...seasons[number - 1],
        episodes: Array.from({ length: counts[number - 1] }, (_, i) => ({
          seasonNumber: number,
          episodeNumber: i + 1,
          name: `S${number} Episode ${i + 1}`,
        })),
      }));
    try {
      const html = renderToStaticMarkup(
        await TitleDetailPage({ params: Promise.resolve({ id: "db-series" }) }),
      );
      expect(html).toContain("currently Watching");
      expect(html).not.toContain("currently Watched");
      expect(html).toContain("45 / 103");
      for (let n = 1; n <= 5; n++) expect(html).toContain(`S${n}`);
      expect(html).toContain("S3 Episode 1");
      expect(episodeDetails).toHaveBeenCalledWith("1411", 3);
    } finally {
      details.mockRestore();
      episodeDetails.mockRestore();
      authMock.mockResolvedValue(null);
      vi.mocked(prisma.title.findUnique).mockResolvedValue(null);
    }
  });
  it("loads the names of a season that was ticked before it was opened", async () => {
    const seasons = [1, 2].map((seasonNumber) => ({
      seasonNumber,
      name: `Season ${seasonNumber}`,
      episodeCount: 2,
    }));
    vi.mocked(prisma.title.findUnique).mockResolvedValue({
      id: "series",
      externalSource: "tmdb",
      externalId: "1411",
      title: "Person of Interest",
      type: "TV",
      year: 2011,
      posterUrl: "/poster.jpg",
      backdropUrl: "/backdrop.jpg",
      overview: "A series",
      genres: [],
      seasons: seasons.map((season) => ({
        ...season,
        episodes: [1, 2].map((n) => ({
          id: `${season.seasonNumber}:${n}`,
          episodeNumber: n,
          name: `Episode ${n}`,
          airDate: null,
          runtime: null,
        })),
      })),
      userTitles: [{ id: "entry", status: "WATCHING", rating: null }],
    } as never);
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue({
      ...catalogTitle("27205"),
      externalId: "1411",
      type: "TV",
      seasons,
    });
    // Only the last episode is not watched, so the page opens on season 2.
    vi.mocked(prisma.userEpisode.findMany).mockResolvedValue(
      ["1:1", "1:2", "2:1"].map((episodeId) => ({ episodeId })) as never,
    );
    vi.mocked(metadataService.getTvSeason).mockImplementation(async (_id, seasonNumber) => ({
      ...seasons[seasonNumber - 1],
      // The catalogue does not list the second episode.
      episodes: [
        { seasonNumber, episodeNumber: 1, name: "Real name", airDate: "2012-09-27", runtime: 44 },
      ],
    }));

    const open = async () =>
      renderToStaticMarkup(await TitleDetailPage({ params: Promise.resolve({ id: "db-series" }) }));
    const html = await open();
    expect(metadataService.getTvSeason).toHaveBeenLastCalledWith("1411", 2);
    expect(html).toContain("Real name");
    expect(html).toContain("Episode 2");
    expect(html).toContain("3 / 4");

    vi.mocked(metadataService.getTvSeason).mockRejectedValue(new Error("offline"));
    expect(await open()).toContain("Episode 1");
  });

  describe("while the catalogue is away", () => {
    const onShelf = (entry: object) =>
      vi.mocked(prisma.title.findUnique).mockResolvedValue({
        ...catalogTitle("16498"),
        id: "titan",
        seasons: [],
        userTitles: [{ status: "WATCHING" }],
        ...entry,
      } as never);
    const open = async (id: string) =>
      renderToStaticMarkup(await TitleDetailPage({ params: Promise.resolve({ id }) }));

    it("shows what the shelf knows, says so, and does not take an anime for a film", async () => {
      onShelf({});
      const html = await open("db-titan");
      expect(html).toContain("Attack on Titan");
      expect(html).toContain("AniList is not answering");
      expect(html).not.toContain("Feature Film");
      expect(html).toContain("No episode details yet");

      // A film that was opened before is known to be one
      onShelf({ seasons: [{ seasonNumber: 1, episodeCount: 1, episodes: [] }] });
      expect(await open("db-titan")).toContain("Feature Film");
      onShelf({ isFilm: true, runtime: 106 });
      const film = await open("db-titan");
      expect(film).toContain("Feature Film");
      expect(film).toContain("1h 46m");
    });

    it("does not wait longer than a few seconds for a title on the shelf", async () => {
      vi.useFakeTimers();
      try {
        onShelf({ externalSource: "tmdb", externalId: "1399", type: "TV" });
        vi.mocked(metadataService.getTitleDetails).mockReturnValue(new Promise(() => {}));
        const html = open("tmdb-1399");
        await vi.advanceTimersByTimeAsync(3000);
        expect(await html).toContain("TMDB is not answering");
        // It would only be waited for once more.
        expect(metadataService.getTvSeason).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not say that a title does not exist if nobody can tell", async () => {
      const html = await open("tmdb-603");
      expect(html).toContain("This title could not load");
      expect(html).toContain("TMDB is not answering right now");
      expect(html).not.toContain("Title Not Found");

      vi.mocked(metadataService.getTitleDetails).mockRejectedValue(new Error("TMDB error (404)"));
      expect(await open("tmdb-603")).toContain("Title Not Found");
      // Taken out of the catalogue, but still on the shelf
      onShelf({});
      const kept = await open("db-titan");
      expect(kept).toContain("Attack on Titan");
      expect(kept).not.toContain("is not answering");
    });
  });

  it("renders movie detail view with synopsis, cast preview, and metadata panel", async () => {
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue(catalogTitle("27205"));
    vi.mocked(prisma.title.findUnique).mockResolvedValue({
      ...catalogTitle("27205"),
      id: "inception",
      seasons: [],
      userTitles: [{ status: "WATCHED", rating: 9.5, startedAt: null, watchedAt: null }],
    } as never);

    const page = await TitleDetailPage({
      params: Promise.resolve({ id: "tmdb-27205" }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Inception");
    expect(html).toContain("(2010)");
    expect(html).toContain("Movie");
    expect(html).toContain("Watched");
    expect(html).toContain("9.5/10");
    expect(html).toContain("Back to Library");

    // Synopsis
    expect(html).toContain("Synopsis");
    expect(html).toContain("Cobb, a skilled thief");

    // Cast Preview
    expect(html).toContain("Cast &amp; Characters");
    expect(html).toContain("Leonardo DiCaprio");
    expect(html).toContain("Dom Cobb");
    expect(html).toContain("Joseph Gordon-Levitt");

    // Metadata Overview Panel
    expect(html).toContain("About &amp; Overview");
    expect(html).toContain("Christopher Nolan");
    expect(html).toContain("Warner Bros. Pictures");
    expect(html).toContain("148m (2h 28m)");
    expect(html).toContain("View on TMDB");

    // Status Selector Shelf Panel (Day 22), Rating Control (Day 24) & Date Tracker (Day 25)
    expect(html).toContain("Your Shelf");
    expect(html).toContain("Click status to change or untrack");
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Your rating"');
    expect(html).toContain("Watch Dates:");
  });

  it("renders anime detail view with cast, metadata, and episodes breakdown", async () => {
    vi.mocked(metadataService.getTitleDetails).mockResolvedValue(catalogTitle("16498"));

    const page = await TitleDetailPage({
      params: Promise.resolve({ id: "anilist-16498" }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Attack on Titan");
    expect(html).toContain("(2013)");
    expect(html).toContain("Anime");
    expect(html).toContain("Synopsis");

    // Cast Preview
    expect(html).toContain("Cast &amp; Characters");
    expect(html).toContain("Yuki Kaji");
    expect(html).toContain("Eren Yeager");

    // Metadata Overview Panel
    expect(html).toContain("About &amp; Overview");
    expect(html).toContain("Tetsurō Araki");
    expect(html).toContain("Wit Studio, MAPPA");
    expect(html).toContain("View on AniList");

    // Episodes breakdown
    expect(html).toContain("Episodes");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("To You, in 2000 Years");
  });

  it("renders not found state for nonexistent title ID", async () => {
    const page = await TitleDetailPage({
      params: Promise.resolve({ id: "nonexistent-id-99999" }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Title Not Found");
    expect(html).toContain("Back to Library");
  });

  it("resolves and renders database title by db- prefix with movie watch section", async () => {
    vi.mocked(prisma.title.findUnique).mockResolvedValueOnce({
      id: "cmvc5p3zc0000lqyos10oe8ov",
      externalSource: "tmdb",
      externalId: "13223",
      title: "Gran Torino",
      type: "MOVIE",
      year: 2008,
      overview: "Disgruntled Korean War veteran Walt Kowalski sets out to reform his neighbor.",
      posterUrl: "https://image.tmdb.org/t/p/w500/zUybYvxWdAJy5hhYovsXtHSWI1l.jpg",
      backdropUrl: null,
      genres: ["Drama"],
      seasons: [],
      userTitles: [
        {
          id: "ut-1",
          status: "WATCHED",
          rating: 8.5,
          startedAt: null,
          watchedAt: new Date("2026-10-17T00:00:00.000Z"),
        },
      ],
    } as unknown as never);

    const page = await TitleDetailPage({
      params: Promise.resolve({ id: "db-cmvc5p3zc0000lqyos10oe8ov" }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Gran Torino");
    expect(html).toContain("Feature Film Watch Progress");
    expect(html).toContain("Mark Unwatched");
  });

  it("resolves external slug tmdb-1411 as TV when database contains Person of Interest TV record", async () => {
    vi.mocked(prisma.title.findUnique).mockResolvedValueOnce({
      id: "cmvc5p3zc0000lqyos10oe8poi",
      externalSource: "tmdb",
      externalId: "1411",
      title: "Person of Interest",
      type: "TV",
      year: 2011,
      overview: "An ex-CIA agent and a mysterious billionaire prevent violent crimes.",
      posterUrl: "https://image.tmdb.org/t/p/w500/poi.jpg",
      backdropUrl: null,
      genres: ["Action", "Drama", "Sci-Fi"],
      seasons: [
        {
          id: "s-1",
          seasonNumber: 1,
          name: "Season 1",
          episodeCount: 23,
          episodes: [
            { id: "ep-1", episodeNumber: 1, name: "Pilot", airDate: "2011-09-22", runtime: 43 },
          ],
        },
        {
          id: "s-2",
          seasonNumber: 2,
          name: "Season 2",
          episodeCount: 22,
          episodes: [
            {
              id: "ep-2",
              episodeNumber: 1,
              name: "The Contingency",
              airDate: "2012-09-27",
              runtime: 43,
            },
          ],
        },
      ],
      userTitles: [
        {
          id: "ut-2",
          status: "WATCHING",
          rating: 9.0,
          startedAt: new Date("2026-10-10T00:00:00.000Z"),
          watchedAt: null,
        },
      ],
    } as unknown as never);

    const page = await TitleDetailPage({
      params: Promise.resolve({ id: "tmdb-1411" }),
      searchParams: Promise.resolve({ season: "2" }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Person of Interest");
    expect(html).toContain("TV Show");
    expect(html).toContain("S1");
    expect(html).toContain("S2");
    expect(html).toContain("The Contingency");
    expect(html).not.toContain("Feature Film Watch Progress");
  });
});
