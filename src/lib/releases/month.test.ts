import { describe, expect, it } from "vitest";
import { addMonths, moveByKey, weeksOf } from "./month";

describe("weeksOf", () => {
  const show = (month: string) =>
    weeksOf(month).map((week) => week.map((day) => day?.slice(8) ?? "--").join(" "));

  it("starts on Sunday, and leaves out the days of other months", () => {
    expect(show("2027-01")).toEqual([
      "-- -- -- -- -- 01 02",
      "03 04 05 06 07 08 09",
      "10 11 12 13 14 15 16",
      "17 18 19 20 21 22 23",
      "24 25 26 27 28 29 30",
      "31 -- -- -- -- -- --",
    ]);
  });

  it("has every day once, in months of four to six weeks", () => {
    expect(show("2026-02")).toHaveLength(4);
    for (const [month, count] of [
      ["2026-02", 28],
      ["2028-02", 29],
      ["2027-04", 30],
      ["2026-12", 31],
    ] as const) {
      const days = weeksOf(month)
        .flat()
        .filter((day) => day !== null);
      expect(days).toHaveLength(count);
      expect(new Set(days).size).toBe(count);
      expect(days.every((day) => day.startsWith(month))).toBe(true);
    }
  });
});

it("keeps the date in another month, or takes the last one", () => {
  expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
  expect(addMonths("2027-05-31", -1)).toBe("2027-04-30");
});

it.each([
  ["ArrowLeft", "2027-01-01", "2026-12-31"],
  ["ArrowRight", "2027-01-31", "2027-02-01"],
  ["ArrowUp", "2027-01-06", "2026-12-30"],
  ["ArrowDown", "2027-01-06", "2027-01-13"],
  ["PageUp", "2027-03-30", "2027-02-28"],
  ["PageDown", "2027-01-06", "2027-02-06"],
  ["Home", "2027-01-06", "2027-01-03"],
  ["End", "2027-01-06", "2027-01-09"],
  // The week goes on in another month
  ["Home", "2027-01-02", "2027-01-01"],
  ["End", "2027-01-31", "2027-01-31"],
  ["Enter", "2027-01-06", null],
  ["a", "2027-01-06", null],
])("%s leads from %s to %s", (key, from, to) => expect(moveByKey(key, from)).toBe(to));
