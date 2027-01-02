import { describe, expect, it } from "vitest";
import type { Activity, UntickedSeries, Viewings } from "./activity";
import { computeStatistics, yearsOf } from "./statistics";

const group = (day: string | null, changes: Partial<Viewings> = {}): Viewings => ({
  day,
  isFilm: false,
  isRewatch: false,
  count: 1,
  minutes: 40,
  withoutLength: 0,
  ...changes,
});
const unticked = (title: string, day: string | null): UntickedSeries => ({
  id: title,
  title,
  type: "TV",
  day,
});
const onDays = (...days: string[]): Activity => ({
  timeZone: null,
  today: "2027-01-05",
  viewings: days.map((day) => group(day)),
  untickedSeries: [],
});

describe("computeStatistics", () => {
  const activity: Activity = {
    timeZone: null,
    today: "2027-01-05",
    viewings: [
      group("2026-12-31", { count: 3, minutes: 80, withoutLength: 1 }),
      group("2027-01-01", { isFilm: true, minutes: 116 }),
      group("2027-01-01", { isFilm: true, isRewatch: true, minutes: 90 }),
      group("2027-01-02", { isRewatch: true, count: 2, minutes: 60 }),
      group(null, { isFilm: true, count: 2, minutes: 100, withoutLength: 1 }),
    ],
    untickedSeries: [
      unticked("The Wire", "2026-05-05"),
      unticked("Monster", "2027-01-02"),
      unticked("Dark", null),
    ],
  };

  it("adds up all time, with what has no date", () => {
    expect(computeStatistics(activity, null)).toMatchObject({
      minutes: 446,
      films: { count: 4, rewatches: 1, withoutLength: 1 },
      episodes: { count: 5, rewatches: 2, withoutLength: 1 },
      undated: 2,
      untickedSeries: [{ title: "The Wire" }, { title: "Monster" }, { title: "Dark" }],
    });
  });

  it("adds up a year, without what has no date", () => {
    expect(computeStatistics(activity, 2027)).toMatchObject({
      minutes: 266,
      films: { count: 2, rewatches: 1, withoutLength: 0 },
      episodes: { count: 2, rewatches: 2, withoutLength: 0 },
      undated: 0,
      untickedSeries: [{ title: "Monster" }],
    });
  });

  it("is empty for a year without anything", () => {
    const none = { count: 0, rewatches: 0, withoutLength: 0 };
    expect(computeStatistics(activity, 2020)).toEqual({
      minutes: 0,
      films: none,
      episodes: none,
      longestStreak: null,
      currentStreak: null,
      undated: 0,
      untickedSeries: [],
    });
  });

  it("names the years, the newest first", () => expect(yearsOf(activity)).toEqual([2027, 2026]));

  it("names this year before anything was watched in it", () =>
    expect(yearsOf({ ...onDays("2024-03-01"), today: "2027-01-01" })).toEqual([2027, 2024]));
});

describe("streaks", () => {
  it("count days in a row, however much was watched and in any order", () => {
    const activity = onDays("2026-03-02", "2026-03-01", "2026-02-28", "2026-03-02", "2026-03-05");
    expect(computeStatistics(activity, null).longestStreak).toEqual({
      days: 3,
      from: "2026-02-28",
      to: "2026-03-02",
    });
  });

  it("name the first one of the same length", () =>
    expect(computeStatistics(onDays("2026-03-01", "2026-03-08"), null).longestStreak).toMatchObject(
      { from: "2026-03-01" },
    ));

  it.each([
    ["goes on today", ["2027-01-04", "2027-01-05"], 2],
    ["can still go on today", ["2027-01-03", "2027-01-04"], 2],
    ["ended the day before yesterday", ["2027-01-02", "2027-01-03"], undefined],
    ["has not begun", ["2027-01-07"], undefined],
  ])("the current one: %s", (_, days, expected) =>
    expect(computeStatistics(onDays(...days), null).currentStreak?.days).toBe(expected),
  );

  it("end with the year", () => {
    const activity = {
      ...onDays("2026-12-30", "2026-12-31", "2027-01-01"),
      today: "2027-01-01",
    };
    expect(computeStatistics(activity, null).currentStreak?.days).toBe(3);
    expect(computeStatistics(activity, 2027).currentStreak?.days).toBe(1);
    // Yesterday was part of it, but the year is over.
    expect(computeStatistics(activity, 2026)).toMatchObject({
      longestStreak: { days: 2, to: "2026-12-31" },
      currentStreak: null,
    });
  });
});
