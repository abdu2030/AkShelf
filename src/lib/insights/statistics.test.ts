import { describe, expect, it } from "vitest";
import type { Activity, ShelfTitle, UntickedSeries, Viewings } from "./activity";
import { computeStatistics, countByMonth, yearsOf } from "./statistics";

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
  titles: [],
});
const titled = (
  genres: string[],
  years: number[],
  rating: number | null = null,
  isWatched = true,
): ShelfTitle => ({ genres, years, rating, isWatched });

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
    titles: [],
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
    expect(computeStatistics(activity, 2020)).toMatchObject({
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

describe("genres and ratings", () => {
  const activity: Activity = {
    ...onDays("2026-12-31"),
    titles: [
      titled(["Drama", "Science Fiction", "Fantasy"], [2026, 2027], 8.9),
      titled(["Drama", "Science Fiction"], [2026], 10),
      titled(["Science Fiction"], [], 1),
      titled([], [2026]),
      titled(["Western"], [], 8, false),
    ],
  };

  it("counts the titles of every genre, the most frequent first", () => {
    expect(computeStatistics(activity, null).genres).toEqual({
      genres: [
        { name: "Science Fiction", titles: 3 },
        { name: "Drama", titles: 2 },
        { name: "Fantasy", titles: 1 },
      ],
      titles: 3,
      withoutGenre: 1,
    });
    expect(computeStatistics(activity, 2027).genres).toMatchObject({ titles: 1, withoutGenre: 0 });
    expect(computeStatistics(activity, 2025).genres).toEqual({
      genres: [],
      titles: 0,
      withoutGenre: 0,
    });
  });

  it("counts ratings from 1 to 10, for all time also of what was not watched", () => {
    const all = computeStatistics(activity, null).ratings;
    // 6.975 on average
    expect(all).toEqual({ counts: [1, 0, 0, 0, 0, 0, 0, 2, 0, 1], rated: 4, average: 7 });
    expect(computeStatistics(activity, 2026).ratings).toMatchObject({
      counts: [0, 0, 0, 0, 0, 0, 0, 1, 0, 1],
      rated: 2,
    });
    expect(computeStatistics(activity, 2025).ratings).toMatchObject({ rated: 0, average: null });
  });
});

describe("countByMonth", () => {
  const show = (year: number | null) =>
    countByMonth(
      { "2026-01-31": [9, 9], "2026-02-01": [1, 0], "2026-02-28": [2, 5], "2027-01-31": [0, 4] },
      year,
      "2027-01-31",
    );

  it("has the twelve months until this one for all time", () => {
    const months = show(null);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: "2026-02", films: 3, episodes: 5, isToCome: false });
    expect(months[11]).toEqual({ month: "2027-01", films: 0, episodes: 4, isToCome: false });
  });

  it("has all months of a year, and knows which are still to come", () => {
    expect(show(2026).map(({ films }) => films)).toEqual([9, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(show(2026).some(({ isToCome }) => isToCome)).toBe(false);
    expect(show(2027).map(({ isToCome }) => isToCome)).toEqual([false, ...Array(11).fill(true)]);
  });
});
