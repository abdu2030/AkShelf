import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ user: { findUnique: vi.fn() }, $queryRaw: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/db/retry", () => ({ withDbRetry: (run: () => unknown) => run() }));

import { getNewSeasons } from "./new-seasons";

// Half past one at night on January 3 in Addis Ababa
const now = new Date("2027-01-02T22:30:00Z");

/** An episode that is not ticked, of a finished series. "3:5" is season 3, episode 5. */
const episode = (title: string, position: string, when: string, series: object = {}) => {
  const [season, number] = position.split(":").map(Number);
  return {
    id: title.toLowerCase(),
    externalSource: "tmdb",
    externalId: "1",
    title,
    type: "TV",
    posterUrl: null,
    backdropUrl: null,
    season,
    episode: number,
    airsOn: new Date(when.slice(0, 10)),
    airsAt: when.length > 10 ? new Date(when) : null,
    watchedAt: new Date("2025-03-01T18:00:00Z"),
    doneAt: new Date("2025-03-01T18:00:00Z"),
    ...series,
  };
};
/** The database gives the last episode first. */
const read = async (...rows: ReturnType<typeof episode>[]) => {
  db.$queryRaw.mockResolvedValue(rows);
  return (await getNewSeasons("owner", now))!.items;
};

describe("getNewSeasons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.user.findUnique.mockResolvedValue({ timeZone: "Africa/Addis_Ababa" });
  });

  it("offers a season that started, and says how many episodes are out", async () => {
    const items = await read(
      episode("Arcane", "2:3", "2027-01-10"),
      episode("Arcane", "2:2", "2027-01-02"),
      episode("Arcane", "2:1", "2026-12-26"),
    );
    expect(items).toEqual([
      {
        id: "arcane",
        externalSource: "tmdb",
        externalId: "1",
        title: "Arcane",
        type: "TV",
        posterUrl: null,
        backdropUrl: null,
        season: 2,
        episodesOut: 2,
        newestOn: "2027-01-02",
        finishedOn: "2025-03-01",
      },
    ]);
  });

  it("does not count if the start of the season was seen or is not known", async () => {
    const [item] = await read(episode("Arcane", "2:7", "2027-01-02"));
    expect(item).toMatchObject({ season: 2, episodesOut: null });
  });

  it("offers the newest season if there were two", async () => {
    const [item, ...others] = await read(
      episode("Arcane", "4:1", "2027-01-01"),
      episode("Arcane", "3:1", "2026-01-01"),
    );
    expect(item).toMatchObject({ season: 4, episodesOut: 1 });
    expect(others).toEqual([]);
  });

  it("waits until the season is out", async () => {
    expect(await read(episode("Arcane", "2:1", "2027-01-04"))).toEqual([]);
    expect(await read(episode("Arcane", "2:1", "2027-01-02T22:31:00Z"))).toEqual([]);
    expect(await read(episode("Arcane", "2:1", "2027-01-02T22:30:00Z"))).toHaveLength(1);
  });

  it.each([
    ["before it", "2025-02-28", false],
    ["on the same day, when nobody knows what was first", "2025-03-01", false],
    ["on the day after", "2025-03-02", true],
    ["an hour before it", "2025-03-01T17:00:00Z", false],
    ["an hour after it", "2025-03-01T19:00:00Z", true],
  ])("compares with when the series was finished: %s", async (_, when, isNew) =>
    expect(await read(episode("Arcane", "2:1", when))).toHaveLength(isNew ? 1 : 0),
  );

  it("does not ask on the day on which the series was marked", async () => {
    const doneAt = new Date("2027-01-01T23:00:00Z");
    expect(await read(episode("A", "2:1", "2027-01-02T20:00:00Z", { doneAt }))).toEqual([]);
  });

  it("keeps the day that the owner has typed, wherever they are", async () => {
    db.user.findUnique.mockResolvedValue({ timeZone: "America/New_York" });
    const date = new Date("2026-06-01T00:00:00Z");
    const typed = { watchedAt: date, doneAt: date };
    const [item, ...others] = await read(
      episode("A", "2:1", "2026-06-02", typed),
      episode("B", "2:1", "2026-06-01", typed),
    );
    expect(item.finishedOn).toBe("2026-06-01");
    expect(others).toEqual([]);
  });

  it("starts with the newest one", async () => {
    const items = await read(
      episode("Old", "2:1", "2026-05-01"),
      episode("B", "2:1", "2026-12-30"),
      episode("A", "2:1", "2026-12-30", { watchedAt: null }),
    );
    expect(items.map(({ title, finishedOn }) => `${title} ${finishedOn}`)).toEqual([
      "A null",
      "B 2025-03-01",
      "Old 2025-03-01",
    ]);
  });

  it("gives nothing if the database is away, so that Home still opens", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    db.$queryRaw.mockRejectedValue(new Error("gone"));
    expect(await getNewSeasons("owner", now)).toBeNull();
  });
});
