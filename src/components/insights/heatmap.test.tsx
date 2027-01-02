import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DayCounts } from "@/lib/insights/statistics";
import { Heatmap } from "./heatmap";

const days: DayCounts = {
  "2025-06-01": [1, 0],
  "2026-01-02": [1, 0],
  "2026-03-04": [1, 3],
  "2026-12-31": [0, 12],
  "2027-01-01": [0, 2],
};

const show = (year: number | null, startDay: string | null = null) => {
  const html = renderToStaticMarkup(
    <Heatmap days={days} year={year} today="2027-01-02" startDay={startDay} onChoose={vi.fn()} />,
  );
  const squares = [...html.matchAll(/<(a|button)[^>]*data-day="([^"]+)"[^>]*>/g)];
  return {
    html,
    text: html.replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " "),
    count: squares.length,
    of: (day: string) => squares.find((square) => square[2] === day)?.[0],
    chosen: squares.filter(([square]) => square.includes('tabindex="0"')).map(([, , day]) => day),
  };
};

describe("Heatmap", () => {
  it("has a square for every day, which says what was watched", () => {
    const { count, of, text } = show(2026);
    expect(count).toBe(365);
    expect(of("2026-03-04")).toMatch(
      /^<a.*data-level="3".*aria-label="Wednesday, March 4, 2026: 1 film and 3 episodes"/,
    );
    expect(of("2026-03-04")).toContain('href="/history?day=2026-03-04"');
    expect(of("2026-12-31")).toMatch(/data-level="4".*12 episodes/);
    expect(of("2026-03-05")).toMatch(/^<button.*data-level="0".*2026: nothing watched"/);
    expect(text).toContain("You watched something on 3 days in 2026.");
  });

  it("shows the last twelve months for all time", () => {
    const { count, of, text } = show(null);
    expect(count).toBe(365);
    expect(of("2026-01-02")).toBeUndefined();
    expect(of("2026-01-03")).toBeDefined();
    expect(of("2027-01-02")).toContain('aria-current="date"');
    expect(text).toContain("You watched something on 3 days in the last twelve months.");
  });

  it("does not offer days that have not come yet", () => {
    const { count, text } = show(2027);
    expect(count).toBe(2);
    expect(text).toContain("You watched something on 1 day in 2027.");
  });

  it("starts with the day of the address, or the latest one with something", () => {
    expect(show(2026).chosen).toEqual(["2026-12-31"]);
    expect(show(2026, "2026-03-05").chosen).toEqual(["2026-03-05"]);
    expect(show(2026, "2025-06-01").chosen).toEqual(["2026-12-31"]);
    expect(show(2027, "2027-05-05").chosen).toEqual(["2027-01-01"]);
    expect(show(2024).chosen).toEqual(["2024-12-31"]);
    expect(show(2024).text).toContain("Nothing watched in 2024.");
  });
});
