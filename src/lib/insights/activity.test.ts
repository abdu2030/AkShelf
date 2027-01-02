import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  userTitle: { findMany: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/db/retry", () => ({ withDbRetry: (run: () => unknown) => run() }));

import { readActivity } from "./activity";

/** What the query itself finds is checked in `shelf.db.test.ts`, in a real database. */
describe("readActivity", () => {
  const now = new Date("2027-01-02T22:30:00Z");
  const title = { id: "t1", title: "Monster", type: "ANIME" };
  const readIn = (timeZone: string | null) => {
    db.user.findUnique.mockResolvedValue({ timeZone });
    return readActivity("owner", now);
  };

  beforeEach(() => {
    db.$queryRaw.mockResolvedValue([]);
    db.userTitle.findMany.mockResolvedValue([
      { watchedAt: new Date("2027-01-01T23:00:00Z"), title },
      { watchedAt: new Date("2027-01-01T00:00:00Z"), title },
      { watchedAt: null, title },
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
  });

  it("fails if the shelf cannot be read, because zeros would be wrong", async () => {
    db.$queryRaw.mockRejectedValue(new Error("gone"));
    await expect(readIn("UTC")).rejects.toThrow("gone");
  });
});
