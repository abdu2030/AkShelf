import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { getCalendar, getRecentAndComing, groupByDay } from "./calendar";

vi.mock("@/lib/db", () => ({
  prisma: { user: { findUnique: vi.fn() }, release: { findMany: vi.fn() } },
}));

type Releases = Parameters<typeof groupByDay>[0];

/** At "2027-01-04" or "2027-01-04T16:30Z" */
const release = (titleId: string, season: number, episode: number, when: string): Releases[0] => ({
  titleId,
  season,
  episode,
  airsOn: new Date(when.slice(0, 10)),
  airsAt: when.length > 10 ? new Date(when) : null,
  title: {
    externalSource: "tmdb",
    externalId: titleId,
    title: `Title ${titleId}`,
    type: season === 0 ? "MOVIE" : "TV",
    posterUrl: null,
  },
});

/** Such as { "2027-01-04": ["a 1x1-3", "b 1x7 7:30 PM"] } */
const read = (releases: Releases, timeZone = "UTC", first = "2027-01-01") =>
  Object.fromEntries(
    groupByDay(releases, timeZone, first).map(({ day, entries }) => [
      day,
      entries.map(({ title, season, firstEpisode, lastEpisode, time }) =>
        [
          title.replace("Title ", ""),
          `${season}x${firstEpisode}${lastEpisode === firstEpisode ? "" : `-${lastEpisode}`}`,
          ...(time ? [time.replaceAll(/\s/g, " ")] : []),
        ].join(" "),
      ),
    ]),
  );

describe("groupByDay", () => {
  it("puts an episode of the night on the day that the owner's clock shows", () => {
    const night = [release("a", 1, 7, "2027-01-04T16:30Z")];
    expect(read(night, "Asia/Tokyo")).toEqual({ "2027-01-05": ["a 1x7 1:30 AM"] });
    expect(read(night, "Africa/Addis_Ababa")).toEqual({ "2027-01-04": ["a 1x7 7:30 PM"] });

    const early = [release("a", 1, 7, "2027-01-04T03:00Z")];
    expect(read(early, "America/Los_Angeles")).toEqual({ "2027-01-03": ["a 1x7 7:00 PM"] });
  });

  it("keeps a date without a time everywhere, and makes up no time", () => {
    for (const timeZone of ["Pacific/Kiritimati", "UTC", "Pacific/Pago_Pago"]) {
      expect(read([release("a", 2, 1, "2027-01-04")], timeZone)).toEqual({
        "2027-01-04": ["a 2x1"],
      });
    }
  });

  it("starts with the first day where the owner is", () => {
    const releases = [
      release("a", 1, 1, "2027-01-03"),
      release("b", 1, 1, "2027-01-04"),
      release("c", 1, 1, "2027-01-03T20:00Z"),
      release("d", 1, 1, "2027-01-03T22:00Z"),
    ];
    expect(read(releases, "Africa/Addis_Ababa", "2027-01-04")).toEqual({
      "2027-01-04": ["b 1x1", "d 1x1 1:00 AM"],
    });
  });

  it("sorts the days, and within a day by time after those without one", () => {
    expect(
      read([
        release("c", 1, 1, "2027-02-01"),
        release("b", 1, 1, "2027-01-04T18:00Z"),
        release("a", 1, 1, "2027-01-04T20:00Z"),
        release("d", 0, 0, "2027-01-04"),
      ]),
    ).toEqual({
      "2027-01-04": ["d 0x0", "b 1x1 6:00 PM", "a 1x1 8:00 PM"],
      "2027-02-01": ["c 1x1"],
    });
  });

  it("shows episodes that come out together as one", () => {
    const at = "2027-01-04T18:00Z";
    expect(
      read([
        ...[3, 1, 2, 5].map((episode) => release("a", 2, episode, "2027-01-04")),
        release("a", 3, 6, "2027-01-04"),
        release("b", 1, 1, at),
        release("b", 1, 2, at),
        release("b", 1, 3, "2027-01-04T18:30Z"),
        release("c", 1, 4, at),
      ]),
    ).toEqual({
      "2027-01-04": [
        ...["a 2x1-3", "a 2x5", "a 3x6"],
        ...["b 1x1-2 6:00 PM", "c 1x4 6:00 PM", "b 1x3 6:30 PM"],
      ],
    });
  });
});

describe("getCalendar", () => {
  const now = new Date("2027-01-31T21:30:00Z");

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.release.findMany).mockResolvedValue([
      release("a", 1, 1, "2027-01-31"),
      release("a", 1, 2, "2027-02-01"),
    ]);
  });

  it("starts with the month of today where the owner is, and reads one day more", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ timeZone: "Asia/Tokyo" } as never);
    const calendar = await getCalendar("owner", now);
    expect(calendar).toMatchObject({ timeZone: "Asia/Tokyo", today: "2027-02-01" });
    expect(calendar.days.map(({ day }) => day)).toEqual(["2027-02-01"]);
    expect(prisma.release.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          airsOn: { gte: new Date("2027-01-31") },
          title: {
            userTitles: {
              some: { userId: "owner", status: { in: ["WATCHING", "PLAN_TO_WATCH"] } },
            },
          },
        },
      }),
    );
  });

  it("starts with UTC, and says that it does not know the time zone", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ timeZone: null } as never);
    const calendar = await getCalendar("owner", now);
    expect(calendar).toMatchObject({ timeZone: null, today: "2027-01-31" });
    expect(calendar.days).toHaveLength(2);
  });
});

describe("getRecentAndComing", () => {
  it("goes back 60 days, so that what came out stays in the calendar app for a while", async () => {
    vi.mocked(prisma.release.findMany).mockResolvedValue([
      release("a", 1, 1, "2026-12-01"),
      release("a", 1, 2, "2026-12-02"),
      release("a", 1, 3, "2027-06-01"),
    ]);
    const days = await getRecentAndComing("owner", new Date("2027-01-31T21:30:00Z"));
    expect(days.map(({ day }) => day)).toEqual(["2026-12-02", "2027-06-01"]);
  });
});
