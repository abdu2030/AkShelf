import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));

// Its digits are only there to roll.
vi.mock("@/components/motion/rolling-number", () => ({
  RollingNumber: ({ value }: { value: string }) => <span>{value}</span>,
}));

import { InsightsView, type Period } from "./insights-view";

const none = { count: 0, rewatches: 0, withoutLength: 0 };
const period = (year: number | null, changes: Partial<Period> = {}): Period => ({
  year,
  minutes: 0,
  films: none,
  episodes: none,
  longestStreak: null,
  currentStreak: null,
  undated: 0,
  untickedSeries: [],
  genres: { genres: [], titles: 0, withoutGenre: 0 },
  ratings: { counts: Array(10).fill(0), rated: 0, average: null },
  ...changes,
});
const streak = (days: number, from: string, to: string) => ({ days, from, to });

const allTime = period(null, {
  minutes: 78_390,
  films: { count: 1200, rewatches: 3, withoutLength: 1 },
  episodes: { count: 96, rewatches: 0, withoutLength: 2 },
  longestStreak: streak(7, "2026-12-28", "2027-01-03"),
  currentStreak: streak(2, "2027-01-08", "2027-01-09"),
  undated: 1,
  untickedSeries: [{ id: "t1", title: "The Wire", type: "TV", day: null }],
});
const show = (...periods: Period[]) => {
  const html = renderToStaticMarkup(
    <InsightsView periods={periods} days={{}} today="2027-01-09" timeZone="Addis Ababa (GMT+3)" />,
  );
  return html.replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ");
};

describe("InsightsView", () => {
  beforeEach(() => {
    search = "";
  });

  it("shows all time first, and says what it does not know", () => {
    const text = show(allTime, period(2027));
    expect(text).toMatch(/Time watched 1,306 hours 30 min That is 54 days and 10 hours/);
    expect(text).toContain("1 film and 2 episodes are missing from this time");
    expect(text).toMatch(/Films 1,200 3 rewatches included Episodes 96 No rewatches/);
    expect(text).toMatch(/Longest streak 7 days Dec 28, 2026 – Jan 3, 2027/);
    expect(text).toMatch(/Current streak 2 days 5 more days to reach your longest one\./);
    expect(text).toContain("You have watched something today already.");
    expect(text).toContain("1 viewing has no date.");
    expect(text).toMatch(/1 series is marked as watched without a ticked episode.*The Wire/);
    expect(text).toContain("midnight in Addis Ababa (GMT+3)");
  });

  it("does not show a time of zero if no length is known", () => {
    const text = show(period(null, { films: { ...none, count: 1, withoutLength: 1 } }));
    expect(text).toContain("Time watched Not known yet");
    expect(text).toContain("1 film is missing");
    expect(text).not.toContain("0 min");
  });

  it("shows the year of the address", () => {
    search = "year=2026";
    const text = show(
      allTime,
      period(2027),
      period(2026, { minutes: 61, longestStreak: streak(1, "2026-05-05", "2026-05-05") }),
    );
    expect(text).toMatch(/1 hour 1 min Less than one whole day/);
    expect(text).toMatch(/Longest streak 1 day May 5, 2026 Current/);
    expect(text).toMatch(/Current streak – 2026 is over\./);
  });

  it("encourages in a year that has just begun", () => {
    search = "year=2027";
    const text = show(allTime, period(2027));
    expect(text).toMatch(/0 hours 0 min Nothing watched in 2027 yet/);
    expect(text).toContain("Watch something today to start one.");
  });

  it.each([
    ["2027-01-08", "Watch something today to keep it going."],
    ["2027-01-09", "You have watched something today already."],
  ])("says whether the streak needs today: until %s", (to, expected) => {
    search = "year=2027";
    const days = streak(3, "2027-01-06", to);
    const text = show(
      allTime,
      period(2027, { films: { ...none, count: 1 }, longestStreak: days, currentStreak: days }),
    );
    expect(text).toContain("This is your longest one of 2027.");
    expect(text).toContain(expected);
  });

  it.each(["1999", "null", "", "2027x"])("falls back to all time: year=%s", (year) => {
    search = `year=${year}`;
    expect(show(allTime, period(2027))).toContain("1,306 hours");
  });

  it("invites to begin if nothing was watched, but names the series that do not count", () => {
    expect(show(period(null), period(2027))).toMatch(/No numbers yet.*Search titles/);
    const text = show(period(null, { untickedSeries: allTime.untickedSeries }), period(2027));
    expect(text).toMatch(/No numbers yet.*The Wire/);
  });
});

describe("the card that opens the Year in Review", () => {
  const some = { films: { count: 2, rewatches: 0, withoutLength: 0 } };
  const linked = (periods: Period[], today: string) =>
    renderToStaticMarkup(
      <InsightsView periods={periods} days={{}} today={today} timeZone="UTC" />,
    ).match(/href="\/insights\/(\d+)"/)?.[1];

  beforeEach(() => {
    search = "";
  });

  it("is about the chosen year, if anything was watched in it", () => {
    const periods = [period(null, some), period(2027), period(2026, some), period(2025, some)];
    search = "year=2025";
    expect(linked(periods, "2027-01-09")).toBe("2025");
    search = "year=2027";
    expect(linked(periods, "2027-01-09")).toBeUndefined();
  });

  it("is about the last whole year for all time, and about this one in December", () => {
    const periods = [period(null, some), period(2027, some), period(2026, some)];
    expect(linked(periods, "2027-11-30")).toBe("2026");
    expect(linked(periods, "2027-12-01")).toBe("2027");
    expect(linked([period(null, some), period(2027, some)], "2027-03-01")).toBe("2027");
    expect(linked([period(null, some), period(2027)], "2027-03-01")).toBeUndefined();
  });
});
