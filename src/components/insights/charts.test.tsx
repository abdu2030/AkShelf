import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { countByMonth } from "@/lib/insights/statistics";
import { GenreChart, MonthChart, RatingChart } from "./charts";

const draw = (chart: React.ReactElement) => {
  const html = renderToStaticMarkup(chart);
  const textOf = (part: string) =>
    part
      .replaceAll(/<[^>]+>/g, " ")
      .replaceAll(/\s+/g, " ")
      .trim();
  const rows = [...html.matchAll(/<tr>(.*?)<\/tr>/g)].map(([, row]) => textOf(row));
  return { html, text: textOf(html), rows };
};

describe("MonthChart", () => {
  const days = { "2027-01-02": [1, 1200], "2027-02-03": [3, 0] } as Record<
    string,
    [number, number]
  >;

  it("has a table with the same numbers, without the months to come", () => {
    const { html, rows } = draw(
      <MonthChart months={countByMonth(days, 2027, "2027-02-10")} year={2027} />,
    );
    expect(rows).toEqual(["Month Films Episodes", "January 2027 1 1,200", "February 2027 3 0"]);
    expect(html).toContain("Films and episodes per month in 2027</caption>");
    expect(html).toContain("<span>1.2K</span>");
    // Two series of twelve columns, hidden from a screen reader, which has the table
    expect(html.match(/class="chart-bar"/g)).toHaveLength(24);
    expect(html).toMatch(/aria-hidden="true"[^>]*><div class="grid/);
  });

  it("says so if there is nothing", () => {
    const { text, rows } = draw(
      <MonthChart months={countByMonth(days, 2025, "2027-02-10")} year={2025} />,
    );
    expect(text).toContain("Nothing watched in 2025 yet.");
    expect(rows).toEqual([]);
  });
});

describe("GenreChart", () => {
  const genres = Array.from({ length: 10 }, (_, index) => ({
    name: `Genre ${index}`,
    titles: index === 9 ? 1 : 100 - index,
  }));

  it("shows the first eight, and all in the table", () => {
    const { html, text, rows } = draw(
      <GenreChart counts={{ genres, titles: 200, withoutGenre: 2 }} year={null} />,
    );
    expect(html.match(/class="chart-row"/g)).toHaveLength(8);
    expect(rows).toHaveLength(11);
    expect(rows.slice(1, 3)).toEqual(["Genre 0 100 50%", "Genre 1 99 50%"]);
    expect(rows.at(-1)).toBe("Genre 9 1 &lt;1%");
    expect(text).toContain("Share of the 200 titles you watched so far.");
    expect(text).toContain("2 more genres are in the table.");
    expect(text).toContain("2 titles have no known genre and are left out.");
  });

  it("says so if no genre is known", () => {
    const { text } = draw(
      <GenreChart counts={{ genres: [], titles: 0, withoutGenre: 1 }} year={2026} />,
    );
    expect(text).toContain("No genre of what you watched in 2026 is known.");
  });
});

describe("RatingChart", () => {
  it("names what each column contains", () => {
    const counts = [0, 0, 0, 0, 0, 0, 1, 1, 2, 1];
    const { html, text, rows } = draw(
      <RatingChart counts={{ counts, rated: 5, average: 8.84 }} year={2026} />,
    );
    const names = [...html.matchAll(/chart-name">(.*?)<\/span>/g)].map(([, name]) => name);
    expect(names.map((name) => name.replaceAll(/<[^>]+>/g, ""))).toEqual(
      counts.map((_, index) => String(index + 1)),
    );
    expect(text).toContain("5 titles rated, 8.8 on average.");
    expect(rows.slice(-3)).toEqual(["8 to 8.9 1", "9 to 9.9 2", "10 1"]);
  });

  it.each([
    [null, "You have not rated anything yet."],
    [2026, "Nothing you watched in 2026 is rated."],
  ])("says so without ratings: %s", (year, message) => {
    const { text, rows } = draw(
      <RatingChart counts={{ counts: Array(10).fill(0), rated: 0, average: null }} year={year} />,
    );
    expect(text).toContain(message);
    expect(rows).toEqual([]);
  });
});
