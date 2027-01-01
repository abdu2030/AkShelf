import { describe, expect, it } from "vitest";
import { describeGap, keepOldDate, sortRewatches } from "./watch";

describe("keepOldDate", () => {
  const now = new Date("2026-12-31T20:00:00Z");
  const old = new Date("2024-05-03T00:00:00Z");
  const fresh = new Date("2026-12-31T00:00:00Z");

  it("keeps an older date, whatever happens to the title", () => {
    expect(keepOldDate(old, now, now)).toBe(old);
    expect(keepOldDate(old, null, now)).toBe(old);
  });

  it("lets a date of today go, so that a slip can be undone", () => {
    expect(keepOldDate(fresh, null, now)).toBeNull();
    expect(keepOldDate(fresh, now, now)).toBe(now);
  });

  it("takes the new date when there was none", () => {
    expect(keepOldDate(null, now, now)).toBe(now);
    expect(keepOldDate(undefined, null, now)).toBeNull();
  });
});

describe("describeGap", () => {
  it.each([
    ["2024-05-03", "2024-05-03", "Same day"],
    ["2024-05-03", "2024-05-04", "1 day later"],
    ["2024-02-28", "2024-03-01", "2 days later"],
    ["2024-05-03", "2024-05-17", "2 weeks later"],
    ["2024-01-31", "2024-02-29", "4 weeks later"],
    ["2024-05-03", "2024-06-03", "1 month later"],
    ["2023-12-15", "2024-11-14", "10 months later"],
    ["2024-05-03", "2025-05-03", "1 year later"],
    ["2024-05-03", "2025-12-12", "1 year 7 months later"],
    ["1999-10-08", "2026-10-09", "27 years later"],
    ["2024-05-03", "2024-05-02", ""],
  ])("from %s to %s: %s", (from, to, gap) => {
    expect(describeGap(from, to)).toBe(gap);
  });
});

it("sorts rewatches by date, with unknown days last", () => {
  const days = [null, "2026-01-01", "2024-01-01", null];
  const sorted = sortRewatches(days.map((day, i) => ({ id: `${i}`, day, rating: null })));
  expect(sorted.map(({ id }) => id)).toEqual(["2", "1", "0", "3"]);
});
