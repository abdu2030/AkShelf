import { describe, expect, it } from "vitest";
import { isIn, levelOf, monthsOver, moveInHeatmap, spanOf, weeksIn } from "./heatmap";

describe("the days of the heatmap", () => {
  it.each([
    [null, "2027-01-02", "2026-01-03", "2027-01-02", 365],
    [null, "2028-02-29", "2027-03-01", "2028-02-29", 366],
    [2026, "2027-01-02", "2026-01-01", "2026-12-31", 365],
    [2028, "2028-06-01", "2028-01-01", "2028-12-31", 366],
  ])("%s on %s goes from %s to %s", (year, today, from, to, count) => {
    const span = spanOf(year, today);
    expect(span).toEqual({ from, to });
    const weeks = weeksIn(span);
    const days = weeks.flat().filter((day) => day !== null);
    expect([days[0], days.at(-1), new Set(days).size]).toEqual([from, to, count]);
    expect(days).toEqual([...days].sort());
    expect(weeks.length).toBeLessThanOrEqual(54);
    for (const week of weeks) {
      expect(week).toHaveLength(7);
      week.forEach((day, index) => day && expect(new Date(day).getUTCDay()).toBe(index));
    }
  });

  it("names the months above the weeks that begin in them", () => {
    const weeks = weeksIn(spanOf(2026, "2027-01-02"));
    const months = monthsOver(weeks);
    expect(months.map(({ month }) => month.slice(5)).join(" ")).toBe(
      "01 02 03 04 05 06 07 08 09 10 11 12",
    );
    expect(months.reduce((sum, { weeks: count }) => sum + count, 0)).toBe(weeks.length);
    // February 1 is a Sunday.
    expect(months[0].weeks).toBe(5);
  });
});

it("has the same steps in every year", () => {
  expect([0, 1, 2, 3, 4, 6, 7, 500].map(levelOf)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
});

describe("moveInHeatmap", () => {
  const span = spanOf(2026, "2027-01-02");

  it.each([
    ["ArrowUp", "2026-06-09"],
    ["ArrowDown", "2026-06-11"],
    ["ArrowLeft", "2026-06-03"],
    ["ArrowRight", "2026-06-17"],
    ["PageUp", "2026-05-10"],
    ["PageDown", "2026-07-10"],
    ["Home", "2026-01-01"],
    ["End", "2026-12-31"],
    ["Enter", null],
  ])("%s leads to %s", (key, to) => expect(moveInHeatmap(key, "2026-06-10", span)).toBe(to));

  it("does not lead out", () => {
    expect(moveInHeatmap("ArrowLeft", "2026-01-05", span)).toBeNull();
    expect(moveInHeatmap("ArrowDown", "2026-12-31", span)).toBeNull();
    expect(moveInHeatmap("PageDown", "2026-12-05", span)).toBeNull();
    expect(isIn(span, "2027-01-01")).toBe(false);
  });
});
