import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  userTitle: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/db/retry", () => ({ withDbRetry: (run: () => unknown) => run() }));

import { findUnwatched, getOutNow } from "./out-now";

/** "3:5" is season 3, episode 5. */
const at = (position: string) => {
  const [season, episode] = position.split(":").map(Number);
  return { season, episode };
};

describe("findUnwatched", () => {
  const find = (lengths: Record<number, number>, last: string | null, newest: string) => {
    const seasons = Object.entries(lengths).map(([season, episodeCount]) => ({
      seasonNumber: Number(season),
      episodeCount,
    }));
    const out = newest.split(" ").map(at);
    const next = findUnwatched(seasons, last ? at(last) : null, out);
    return next && `${next.season}:${next.episode}, ${next.count}`;
  };

  it.each([
    ["the next episode", { 1: 10 }, "1:4", "1:7", "1:5, 3"],
    ["nothing after the newest one", { 1: 10 }, "1:7", "1:7", null],
    ["nothing if the owner is ahead of the dates", { 1: 10 }, "1:9", "1:7", null],
    ["the start of a new season", { 1: 10, 2: 8 }, "1:10", "2:2", "2:1, 2"],
    ["the rest of the season before it", { 1: 10, 2: 8 }, "1:8", "2:2", "1:9, 4"],
    ["everything since then", { 1: 7, 2: 13, 3: 13 }, "1:5", "3:13", "1:6, 28"],
    ["the first episode of all", { 1: 7, 2: 13 }, null, "2:3", "1:1, 10"],
    ["no specials", { 0: 30, 1: 7 }, null, "1:3", "1:1, 3"],
    ["a season that became longer", { 1: 10, 2: 4 }, "2:6", "3:1 2:8 2:7", "2:7, 3"],
    ["the first season that exists", { 2026: 200, 2027: 90 }, null, "2027:5", "2026:1, 205"],
  ])("finds %s", (_, lengths, last, newest, expected) =>
    expect(find(lengths, last, newest)).toBe(expected),
  );

  it("does not skip or count a season of which the length is not known", () => {
    // Season 2 came out since the title was opened last, or the catalogue was away.
    expect(find({ 1: 9 }, "1:9", "3:1")).toBe("2:1, null");
    expect(find({ 1: 9, 2: 0 }, "1:9", "3:1")).toBe("2:1, null");
    expect(find({ 1: 9 }, "1:5", "3:1")).toBe("1:6, null");
    expect(find({}, null, "2:13")).toBe("1:1, null");
    expect(find({}, null, "1:13")).toBe("1:1, 13");
  });

  it("finds nothing if nothing is out", () => expect(findUnwatched([], null, [])).toBeNull());

  it("offers nothing if the season of the last watched episode may be over", () =>
    expect(find({ 1: 0 }, "1:5", "2:3")).toBeNull());
});

describe("getOutNow", () => {
  // Half past one at night on January 3 in Addis Ababa
  const now = new Date("2027-01-02T22:30:00Z");

  /** A release on a day, or at a time if it has one. */
  const release = (position: string, when: string) => ({
    titleId: "",
    ...at(position),
    airsOn: new Date(when.slice(0, 10)),
    airsAt: when.length > 10 ? new Date(when) : null,
  });
  /** Releases are read with the last one first. */
  const series = (id: string, ...releases: ReturnType<typeof release>[]) => ({
    title: {
      id,
      externalSource: "tmdb",
      externalId: `${id}-1`,
      title: id.toUpperCase(),
      type: "TV",
      posterUrl: null,
      seasons: [{ seasonNumber: 1, episodeCount: 10 }],
      releases,
    },
  });
  /** What the owner ticked last, and when they were last done with it. */
  const setProgress = (ticked: string | null, tickedAt = "2026-12-01", finishedAt?: string) =>
    db.$queryRaw.mockResolvedValue([
      {
        titleId: "a",
        ...(ticked ? at(ticked) : { season: null, episode: null }),
        tickedAt: ticked ? new Date(tickedAt) : null,
        finishedAt: finishedAt ? new Date(finishedAt) : null,
      },
    ]);
  const read = async (...entries: ReturnType<typeof series>[]) => {
    db.userTitle.findMany.mockResolvedValue(entries);
    return (await getOutNow("owner", now))!.items;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    db.user.findUnique.mockResolvedValue({ timeZone: "Africa/Addis_Ababa" });
    db.$queryRaw.mockResolvedValue([]);
  });

  it("gives the next episode, its day, and how many are out", async () => {
    setProgress("1:2");
    const items = await read(
      series(
        "a",
        release("1:5", "2027-01-10"),
        release("1:4", "2027-01-02"),
        release("1:3", "2026-12-26"),
      ),
    );
    expect(items).toEqual([
      {
        id: "a",
        externalSource: "tmdb",
        externalId: "a-1",
        title: "A",
        type: "TV",
        posterUrl: null,
        season: 1,
        episode: 3,
        airedOn: "2026-12-26",
        count: 2,
        isNew: true,
      },
    ]);
  });

  it.each([
    ["a day without a time, as soon as it is that day where the owner is", "2027-01-03", true],
    ["the day after that", "2027-01-04", false],
    ["a time that is over", "2027-01-02T22:30:00Z", true],
    ["a time that is still to come, on the same day", "2027-01-02T22:31:00Z", false],
  ])("knows whether it is out: %s", async (_, when, isOut) =>
    expect(await read(series("a", release("1:1", when)))).toHaveLength(isOut ? 1 : 0),
  );

  it("says on which day it came out where the owner is", async () => {
    const [item] = await read(series("a", release("1:1", "2027-01-01T21:30:00Z")));
    expect(item.airedOn).toBe("2027-01-02");
  });

  it("starts with the newest, and calls it new for a week", async () => {
    const items = await read(
      series("old", release("1:1", "2013-09-29")),
      series("b", release("1:1", "2026-12-27")),
      series("week", release("1:1", "2026-12-26")),
      series("a", release("1:1", "2026-12-27")),
      series("today", release("1:1", "2027-01-03")),
    );
    expect(items.map(({ id, isNew }) => `${id} ${isNew}`)).toEqual([
      "today true",
      "a true",
      "b true",
      "week false",
      "old false",
    ]);
  });

  it("starts after the day on which a series was finished without ticking its episodes", async () => {
    const resumed = series("a", release("3:2", "2026-12-31"), release("3:1", "2026-12-24"));
    setProgress(null, "", "2025-03-01T18:00:00Z");
    const [item] = await read(resumed);
    expect(item).toMatchObject({ season: 3, episode: 1, count: 2, airedOn: "2026-12-24" });
    // Nothing came out since then.
    setProgress(null, "", "2026-12-31T18:00:00Z");
    expect(await read(resumed)).toEqual([]);
  });

  it("goes by what the owner did last: tick an episode, or finish the series", async () => {
    const resumed = series("a", release("3:2", "2026-12-31"), release("3:1", "2026-12-24"));
    // Three episodes ticked, and then the whole series marked as watched
    setProgress("1:3", "2025-02-01", "2025-03-01T18:00:00Z");
    expect((await read(resumed))[0]).toMatchObject({ season: 3, episode: 1, count: 2 });
    // Went on afterwards
    setProgress("3:1", "2026-12-25", "2025-03-01T18:00:00Z");
    expect((await read(resumed))[0]).toMatchObject({ season: 3, episode: 2, count: 1 });
    // The tick of the last episode finished it, so both have the same time
    setProgress("3:1", "2026-12-25", "2026-12-25");
    expect((await read(resumed))[0]).toMatchObject({ season: 3, episode: 2, count: 1 });
  });

  it("has no day if the catalogue's dates do not go back that far", async () => {
    const [item] = await read(series("a", release("2:1", "2027-01-01")));
    expect(item).toMatchObject({ season: 1, episode: 1, airedOn: null, count: 11 });
  });

  it("is in UTC until a browser has told where the owner is", async () => {
    db.user.findUnique.mockResolvedValue({ timeZone: null });
    db.userTitle.findMany.mockResolvedValue([series("a", release("1:1", "2027-01-03"))]);
    expect(await getOutNow("owner", now)).toEqual({
      timeZone: null,
      today: "2027-01-02",
      items: [],
    });
  });

  it("asks only for series that the owner is watching, and up to tomorrow", async () => {
    await read();
    const { where, select } = db.userTitle.findMany.mock.calls[0][0];
    expect(where).toEqual({
      userId: "owner",
      status: "WATCHING",
      title: { type: { not: "MOVIE" } },
    });
    expect(select.title.select.releases.where).toEqual({
      season: { gt: 0 },
      airsOn: { lte: new Date("2027-01-03T22:30:00Z") },
    });
  });

  it("gives nothing if the database is away, so that Home still opens", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    db.$queryRaw.mockRejectedValue(new Error("gone"));
    expect(await getOutNow("owner", now)).toBeNull();
  });
});
