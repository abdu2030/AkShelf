import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CalendarEntry } from "@/lib/releases/calendar";
import { CalendarList } from "./calendar-list";

const entry = (values: Partial<CalendarEntry>): CalendarEntry => ({
  id: "a:1:7",
  href: "/title/tmdb:1?type=TV",
  title: "Some Series",
  type: "TV",
  posterUrl: null,
  season: 1,
  firstEpisode: 7,
  lastEpisode: 7,
  airsAt: null,
  time: null,
  ...values,
});

const render = (day: string, values: Partial<CalendarEntry> = {}) =>
  renderToStaticMarkup(
    <CalendarList today="2026-12-30" days={[{ day, entries: [entry(values)] }]} />,
  );

describe("CalendarList", () => {
  it.each([
    ["2026-12-30", "Today", "Wednesday, December 30<"],
    ["2026-12-31", "Tomorrow", "Thursday, December 31<"],
    ["2027-01-04", "Monday, January 4, 2027", "In 5 days"],
    // The month view shows the past days of this month too
    ["2026-12-29", "Yesterday", "Tuesday, December 29<"],
    ["2026-12-01", "Tuesday, December 1", "29 days ago"],
  ])("names the day %s", (day, heading, detail) => {
    const html = render(day);
    expect(html).toContain(`<time dateTime="${day}">${heading}</time>`);
    expect(html).toContain(detail);
  });

  it("shows a time only if there is one", () => {
    const timed = { airsAt: "2026-12-30T16:30:00.000Z", time: "7:30 PM" };
    expect(render("2026-12-30", timed)).toContain('<time dateTime="2026-12-30T16:30:00.000Z"');
    expect(render("2026-12-30").match(/<time/g)).toHaveLength(1);
  });

  it.each([
    [{}, "S1 E7"],
    [{ firstEpisode: 1, lastEpisode: 10, season: 2 }, "S2 E1–10 (10 episodes)"],
    [{ type: "MOVIE", season: 0, firstEpisode: 0, lastEpisode: 0 }, "Movie"],
    [{ type: "ANIME", season: 0, firstEpisode: 0, lastEpisode: 0 }, "Movie"],
  ] as const)("says what comes out: %o", (values, text) => {
    const html = render("2026-12-30", values);
    expect(html).toContain(`>${text}<`);
    expect(html.includes("Premiere")).toBe(text.includes("E1–"));
  });
});
