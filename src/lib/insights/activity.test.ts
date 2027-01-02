import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/db/retry", () => ({ withDbRetry: (run: () => unknown) => run() }));

import { readActivity } from "./activity";

/** What the query itself finds is checked in `shelf.db.test.ts`, in a real database. */
describe("readActivity", () => {
  const now = new Date("2027-01-02T22:30:00Z");
  const title = { id: "t1", title: "Monster", type: "ANIME" };
  const row = (watchedAt: string | null, changes: object = {}) => ({
    ...title,
    genres: ["Drama"],
    rating: 9,
    isMarked: true,
    watchedAt: watchedAt && new Date(watchedAt),
    isCounted: false,
    years: null,
    ...changes,
  });
  const readIn = (timeZone: string | null) => {
    db.user.findUnique.mockResolvedValue({ timeZone });
    return readActivity("owner", now);
  };

  beforeEach(() => {
    db.$queryRaw
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        row("2027-01-01T23:00:00Z"),
        row("2027-01-01T00:00:00Z"),
        row(null),
        row("2026-01-01T00:00:00Z", { isCounted: true, years: [2025, null, 2026] }),
        row(null, { isMarked: false }),
      ]);
  });

  it.each([
    ["Africa/Addis_Ababa", "2027-01-03", "2027-01-02"],
    ["America/New_York", "2027-01-02", "2027-01-01"],
    [null, "2027-01-02", "2027-01-01"],
  ])("finds the days where the owner is: %s", async (timeZone, today, day) => {
    const activity = await readIn(timeZone);
    expect(activity).toMatchObject({ today, timeZone });
    // A day without a time is the same day everywhere.
    expect(activity.untickedSeries).toEqual(
      [day, "2027-01-01", null].map((day) => ({ ...title, day })),
    );
    expect(activity.titles.map(({ isWatched, years }) => [isWatched, ...years])).toEqual([
      [true, 2027],
      [true, 2027],
      [true],
      [true, 2025, 2026],
      // Rated, but not watched
      [false],
    ]);
  });

  it("fails if the shelf cannot be read, because zeros would be wrong", async () => {
    db.$queryRaw.mockReset().mockRejectedValue(new Error("gone"));
    await expect(readIn("UTC")).rejects.toThrow("gone");
  });
});
