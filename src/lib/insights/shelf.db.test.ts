import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The statistics of a shelf that was counted by hand, in a real database. Only runs with a database
 * for tests: TEST_DATABASE_URL=postgresql://... npx vitest run src/lib/insights
 */
const isReady = vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (url) process.env.DATABASE_URL = url;
  return Boolean(url);
});

import { prisma } from "@/lib/db";
import { readActivity } from "./activity";
import { readDay } from "./day";
import { readReview, type Slide } from "./review";
import { computeStatistics, countByDay, yearsOf } from "./statistics";

const mark = `hand-counted-${Date.now()}`;
const userId = `${mark}-owner`;
const strangerId = `${mark}-stranger`;
const now = new Date("2027-03-10T09:00:00Z");

interface Shelved {
  name: string;
  type?: "MOVIE" | "TV" | "ANIME";
  isFilm?: boolean;
  runtime?: number;
  status?: "WATCHED" | "WATCHING" | "PLAN_TO_WATCH" | "DROPPED";
  watchedAt?: string;
  /** [season, length, when it was ticked, when it came out] */
  episodes?: [number, number | null, string?, string?][];
  rewatches?: (string | null)[];
  genres?: string[];
  rating?: number;
  owner?: string;
}

async function add(entry: Shelved) {
  const { name, type = "MOVIE", isFilm, runtime, status = "WATCHED", watchedAt } = entry;
  const { episodes = [], rewatches = [], genres, rating, owner = userId } = entry;
  const { id: titleId } = await prisma.title.create({
    data: {
      externalSource: "tmdb",
      externalId: `${mark}-${name}`,
      title: name,
      type,
      isFilm,
      runtime,
      genres,
    },
  });
  await prisma.userTitle.create({
    data: { userId: owner, titleId, status, rating, watchedAt: watchedAt && new Date(watchedAt) },
  });
  for (const number of new Set(episodes.map(([season]) => season))) {
    await prisma.season.create({
      data: {
        titleId,
        seasonNumber: number,
        episodes: {
          create: episodes
            .filter(([season]) => season === number)
            .map(([, length, ticked, airDate], index) => ({
              episodeNumber: index + 1,
              runtime: length,
              airDate,
              userEpisodes: ticked
                ? { create: { userId: owner, watchedAt: new Date(ticked) } }
                : undefined,
            })),
        },
      },
    });
  }
  await prisma.watch.createMany({
    data: rewatches.map((day) => ({
      userId: owner,
      titleId,
      watchedAt: day && new Date(day),
      isRewatch: true,
    })),
  });
}

/*
 * Counted by hand, in Addis Ababa (three hours ahead of UTC):
 *
 * 2025-01-10  Chernobyl 1 and 2                          2 episodes  60 min
 * 2026-06-01  Alien, which is on the watchlist again     1 film      90 min
 * 2026-12-28  Dark 1 and 2                               2 episodes 105 min
 * 2026-12-29  Your Name, an anime film                   1 film     106 min
 * 2026-12-30  Heat                                       1 film     170 min
 * 2026-12-31  Chernobyl again: 1 and 2, but not 3        2 episodes  60 min, rewatched
 * 2027-01-01  Arrival at 1:30 at night, and Dark 3       1 film     116 min, 1 episode of unknown length
 * 2027-01-02  Heat again, and Frieren 1                  1 film     170 min, rewatched, 1 episode 24 min
 * 2027-01-03  Lost Film                                  1 film of unknown length
 * 2027-03-09  Frieren 2                                  1 episode   24 min
 * 2027-03-10  Chernobyl 3, which came out in February    1 episode   40 min
 * no date     Jaws, and Jaws again                       2 films    248 min, one of them rewatched
 * genres      Alien, Arrival and Heat have Drama, Chernobyl, Dark and The Wire have Crime and Drama
 * ratings     Arrival 8.5, Heat 9, Dark 9.5, The Wire 10, Up 7, Theirs 1
 *
 * not counted The Wire and Monster, watched without a tick, Up on the watchlist, and the stranger's
 */
const shelf: Shelved[] = [
  {
    name: "Arrival",
    runtime: 116,
    watchedAt: "2026-12-31T22:30:00Z",
    genres: ["Drama"],
    rating: 8.5,
  },
  {
    name: "Heat",
    runtime: 170,
    watchedAt: "2026-12-30",
    rewatches: ["2027-01-02"],
    genres: ["Drama"],
    rating: 9,
  },
  { name: "Lost Film", runtime: 0, watchedAt: "2027-01-03T17:00:00Z" },
  { name: "Jaws", runtime: 124, rewatches: [null] },
  {
    name: "Alien",
    runtime: 90,
    status: "PLAN_TO_WATCH",
    watchedAt: "2026-06-01",
    genres: ["Drama"],
  },
  { name: "Up", runtime: 96, status: "PLAN_TO_WATCH", genres: ["Comedy"], rating: 7 },
  {
    name: "Your Name",
    type: "ANIME",
    isFilm: true,
    runtime: 106,
    watchedAt: "2026-12-29T18:00:00Z",
  },
  {
    name: "Dark",
    type: "TV",
    status: "DROPPED",
    genres: ["Crime", "Drama"],
    rating: 9.5,
    episodes: [
      [1, 50, "2026-12-28T17:00:00Z"],
      [1, 55, "2026-12-28T18:00:00Z"],
      [1, null, "2026-12-31T21:05:00Z"],
      [1, 52],
    ],
  },
  {
    name: "Frieren",
    type: "ANIME",
    isFilm: false,
    runtime: 24,
    status: "WATCHING",
    episodes: [
      [1, null, "2027-01-02T19:00:00Z"],
      [1, null, "2027-03-09T19:00:00Z"],
    ],
  },
  {
    name: "Chernobyl",
    type: "TV",
    watchedAt: "2025-01-10",
    genres: ["Crime", "Drama"],
    episodes: [
      [1, 30, "2025-01-10T19:00:00Z", "2019-05-06"],
      [1, 30, "2025-01-10T20:00:00Z"],
      [2, 40, "2027-03-10T08:00:00Z", "2027-02-01"],
    ],
    rewatches: ["2026-12-31"],
  },
  {
    name: "The Wire",
    type: "TV",
    watchedAt: "2026-05-05",
    episodes: [[1, 60]],
    genres: ["Crime", "Drama"],
    rating: 10,
  },
  { name: "Monster", type: "ANIME", runtime: 24 },
  {
    name: "Theirs",
    runtime: 99,
    watchedAt: "2027-02-02",
    genres: ["Horror"],
    rating: 1,
    owner: strangerId,
  },
  {
    name: "Their series",
    type: "TV",
    status: "WATCHING",
    episodes: [[1, 45, "2027-02-03T10:00:00Z"]],
    owner: strangerId,
  },
];

describe.skipIf(!isReady)("the statistics of a shelf that was counted by hand", () => {
  const read = async (year: number | null) =>
    computeStatistics(await readActivity(userId, now), year);

  beforeAll(async () => {
    for (const id of [userId, strangerId]) {
      await prisma.user.create({
        data: { id, email: `${id}@example.test`, timeZone: "Africa/Addis_Ababa" },
      });
    }
    for (const entry of shelf) await add(entry);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userId, strangerId] } } });
    await prisma.title.deleteMany({ where: { externalId: { startsWith: `${mark}-` } } });
    await prisma.$disconnect();
  });

  it("all time", async () => {
    expect(await read(null)).toEqual({
      minutes: 60 + 90 + 105 + 106 + 170 + 60 + 116 + 170 + 24 + 24 + 40 + 248,
      films: { count: 8, rewatches: 2, withoutLength: 1 },
      episodes: { count: 10, rewatches: 2, withoutLength: 1 },
      longestStreak: { days: 7, from: "2026-12-28", to: "2027-01-03" },
      currentStreak: { days: 2, from: "2027-03-09", to: "2027-03-10" },
      undated: 2,
      untickedSeries: [
        { id: expect.any(String), title: "Monster", type: "ANIME", day: null },
        { id: expect.any(String), title: "The Wire", type: "TV", day: "2026-05-05" },
      ],
      genres: {
        genres: [
          { name: "Drama", titles: 6 },
          { name: "Crime", titles: 3 },
        ],
        titles: 6,
        withoutGenre: 5,
      },
      // Up is rated, but was not watched
      ratings: { counts: [0, 0, 0, 0, 0, 0, 1, 1, 2, 1], rated: 5, average: 8.8 },
    });
  });

  it("2027", async () => {
    expect(await read(2027)).toEqual({
      minutes: 116 + 170 + 24 + 24 + 40,
      films: { count: 3, rewatches: 1, withoutLength: 1 },
      episodes: { count: 4, rewatches: 0, withoutLength: 1 },
      longestStreak: { days: 3, from: "2027-01-01", to: "2027-01-03" },
      currentStreak: { days: 2, from: "2027-03-09", to: "2027-03-10" },
      undated: 0,
      untickedSeries: [],
      // Arrival, Heat, Dark and Chernobyl, but not Lost Film and Frieren
      genres: {
        genres: [
          { name: "Drama", titles: 4 },
          { name: "Crime", titles: 2 },
        ],
        titles: 4,
        withoutGenre: 2,
      },
      ratings: { counts: [0, 0, 0, 0, 0, 0, 0, 1, 2, 0], rated: 3, average: 9 },
    });
  });

  it("2026", async () => {
    expect(await read(2026)).toEqual({
      minutes: 90 + 105 + 106 + 170 + 60,
      films: { count: 3, rewatches: 0, withoutLength: 0 },
      episodes: { count: 4, rewatches: 2, withoutLength: 0 },
      longestStreak: { days: 4, from: "2026-12-28", to: "2026-12-31" },
      currentStreak: null,
      undated: 0,
      untickedSeries: [expect.objectContaining({ title: "The Wire" })],
      // Heat, Alien, Dark, Chernobyl and The Wire, but not Your Name
      genres: {
        genres: [
          { name: "Drama", titles: 5 },
          { name: "Crime", titles: 3 },
        ],
        titles: 5,
        withoutGenre: 1,
      },
      ratings: { counts: [0, 0, 0, 0, 0, 0, 0, 0, 2, 1], rated: 3, average: 9.5 },
    });
  });

  it("tells the story of a year that is over", async () => {
    const review = await readReview(userId, 2026, now);
    expect(review).toMatchObject({ year: 2026, isOver: true });
    const title = <More extends object>(name: string, more: More) => ({
      id: expect.any(String),
      title: name,
      posterUrl: null,
      ...more,
    });
    const slides = review!.slides;
    expect(slides.find(({ kind }) => kind === "months")).toMatchObject({
      best: { month: "2026-12", films: 2, episodes: 4 },
      // As much as on December 31, but earlier
      bestDay: { day: "2026-12-28", films: 0, episodes: 2 },
    });
    expect(slides.filter(({ kind }) => kind !== "months")).toEqual<Slide[]>([
      { kind: "opening", titles: 5, posters: [] },
      {
        kind: "time",
        minutes: 531,
        withoutLength: { films: 0, episodes: 0 },
        // Two episodes of 30 minutes in 2025
        more: 531 - 60,
      },
      { kind: "counts", films: 3, episodes: 4 },
      {
        kind: "edges",
        first: title("Alien", { day: "2026-06-01" }),
        last: title("Chernobyl", { day: "2026-12-31" }),
      },
      {
        kind: "series",
        series: [title("Chernobyl", { episodes: 2 }), title("Dark", { episodes: 2 })],
      },
      {
        kind: "genres",
        genres: [
          { name: "Drama", titles: 5 },
          { name: "Crime", titles: 3 },
        ],
        titles: 5,
      },
      // Arrival was on January 1 where the owner is
      { kind: "ratings", best: [title("Dark", { rating: 9.5 }), title("Heat", { rating: 9 })] },
      { kind: "streak", days: 4, from: "2026-12-28", to: "2026-12-31" },
      {
        kind: "closing",
        titles: 5,
        minutes: 531,
        films: 3,
        episodes: 4,
        streak: 4,
        genre: "Drama",
        series: "Chernobyl",
        best: "Dark",
        posters: [],
      },
    ]);
  });

  it("leaves out what there is nothing to say about", async () => {
    // Two episodes of Chernobyl on one evening
    const quiet = await readReview(userId, 2025, now);
    expect(quiet?.slides.map(({ kind }) => kind)).toEqual([
      "opening",
      "time",
      "counts",
      "cast",
      "closing",
    ]);
    expect(quiet?.slides[3]).toMatchObject({
      titles: [
        {
          title: "Chernobyl",
          isFilm: false,
          viewings: 2,
          rating: null,
          firstDay: "2025-01-10",
          lastDay: "2025-01-10",
        },
      ],
    });
    expect(await readReview(userId, 2024, now)).toBeNull();
    // Only on the shelf of somebody else
    expect(await readReview(strangerId, 2026, now)).toBeNull();
  });

  it("does not tell the end of a year that goes on", async () => {
    const review = await readReview(userId, 2027, now);
    expect(review?.isOver).toBe(false);
    expect(review?.slides).toContainEqual(
      expect.objectContaining({
        kind: "edges",
        // Five minutes after midnight, and before Arrival
        first: expect.objectContaining({ title: "Dark", day: "2027-01-01" }),
        last: null,
      }),
    );
    // Lost Film has no known length, and half a year cannot be compared with a whole one.
    expect(review?.slides).toContainEqual(
      expect.objectContaining({ withoutLength: { films: 1, episodes: 1 }, more: null }),
    );
  });

  it("lists the same on a day as its square in the heatmap counts", async () => {
    const days = countByDay(await readActivity(userId, now));
    expect(days).toEqual({
      "2025-01-10": [0, 2],
      "2026-06-01": [1, 0],
      "2026-12-28": [0, 2],
      "2026-12-29": [1, 0],
      "2026-12-30": [1, 0],
      "2026-12-31": [0, 2],
      "2027-01-01": [1, 1],
      "2027-01-02": [1, 1],
      "2027-01-03": [1, 0],
      "2027-03-09": [0, 1],
      "2027-03-10": [0, 1],
    });
    for (const [day, counts] of Object.entries(days)) {
      const { entries } = await readDay(userId, day, now);
      const films = entries.filter(({ isFilm }) => isFilm).length;
      const episodes = entries.reduce((sum, entry) => sum + entry.episodes.length, 0);
      expect([films, episodes], day).toEqual(counts);
    }
  });

  it("lists a day, the latest first, with the time where the owner is", async () => {
    const list = async (day: string) =>
      (await readDay(userId, day, now)).entries.map((entry) => [
        entry.title,
        entry.season,
        entry.episodes,
        entry.rewatchId !== null,
        entry.minutes,
        entry.withoutLength,
        entry.time?.replaceAll(/\s/g, " "),
      ]);
    expect(await list("2027-01-01")).toEqual([
      ["Arrival", null, [], false, 116, 0, "1:30 AM"],
      ["Dark", 1, [3], false, 0, 1, "12:05 AM"],
    ]);
    // A rewatch has no time, and leaves out the season that came out later.
    expect(await list("2026-12-31")).toEqual([["Chernobyl", 1, [1, 2], true, 60, 0, undefined]]);
    expect(await list("2026-05-05")).toEqual([]);
  });

  it("names the years", async () =>
    expect(yearsOf(await readActivity(userId, now))).toEqual([2027, 2026, 2025]));
});
