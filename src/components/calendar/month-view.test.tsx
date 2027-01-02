import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CalendarDay } from "@/lib/releases/calendar";
import { MonthView } from "./month-view";

/** A day on which titles with these names come out. */
const makeDay = (day: string, ...titles: string[]): CalendarDay => ({
  day,
  entries: titles.map((title) => ({
    id: `${day}:${title}`,
    href: `/title/tmdb:${title}?type=TV`,
    title,
    type: "TV",
    posterUrl: null,
    season: 2,
    firstEpisode: 3,
    lastEpisode: 3,
    airsAt: null,
    time: null,
  })),
});

const days = [
  makeDay("2026-12-02", "Past"),
  makeDay("2026-12-24", "One", "Two", "Three", "Four", "Five"),
  makeDay("2027-02-10", "Later"),
];

const render = (startDay: string | null, releases = days) => {
  const html = renderToStaticMarkup(
    <MonthView days={releases} today="2026-12-20" startDay={startDay} onChoose={() => {}} />,
  );
  const button = (label: string) =>
    html.match(/<button[^>]*>/g)!.find((tag) => tag.includes(`aria-label="${label}`));
  return { html, button, panel: html.slice(html.indexOf("<section")) };
};

describe("MonthView", () => {
  it("starts with today, the only day in the tab order", () => {
    const { html, button, panel } = render(null);
    expect(html).toContain("December 2026");
    expect(
      html.match(/<button[^>]*class="month-day/g) ?? html.match(/month-day group/g),
    ).toHaveLength(31);
    expect(button("Sunday, December 20")).toMatch(/tabindex="0".*aria-current="date"/);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(panel).toContain("Today");
    expect(panel).toContain("Nothing on this day.");
  });

  it("names what comes out, and counts what does not fit", () => {
    const { html, button } = render(null);
    expect(button("Thursday, December 24: One, Two, Three, Four, Five")).toBeDefined();
    // One poster on a phone and three elsewhere
    expect(html).toContain("+4<");
    expect(html).toContain("+2<");
    expect(button("Wednesday, December 2: Past")).toContain("month-day-past");
  });

  it("opens the day of the address, as after a visit to one of its titles", () => {
    const { html, panel } = render("2027-02-10");
    expect(html).toContain("February 2027");
    expect(panel).toContain("/title/tmdb:Later");
    expect(html).toContain(">Today</button>");
  });

  it("leads on from a month in which nothing comes out", () => {
    const { panel } = render("2027-01-01");
    expect(panel).toContain("Nothing comes out in January 2027.");
    expect(panel).toContain("Go to February 2027");
  });

  it.each(["2026-11-30", "2027-03-01", "2027-01-32", "2027-02-29", "2027-02", "banana", ""])(
    "shows today instead of %s",
    (day) => expect(render(day).html).toContain("December 2026"),
  );

  it("ends with the month of the last release", () => {
    expect(render(null).button("Next month")).toContain('aria-disabled="false"');
    expect(render(null).button("Previous month")).toContain('aria-disabled="true"');
    expect(render("2027-02-10").button("Next month")).toContain('aria-disabled="true"');
    expect(render(null, [days[0]]).button("Next month")).toContain('aria-disabled="true"');
  });
});
