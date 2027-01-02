import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/actions/new-seasons", () => ({ skipSeasonAction: vi.fn() }));
vi.mock("@/actions/tracking", () => ({
  undoProgressAction: vi.fn(),
  updateTitleStatusAction: vi.fn(),
}));

import type { NewSeason } from "@/lib/releases/new-seasons";
import { NewSeasons } from "./new-seasons";

const item: NewSeason = {
  id: "arcane",
  externalSource: "tmdb",
  externalId: "94605",
  title: "Arcane",
  type: "TV",
  posterUrl: null,
  backdropUrl: null,
  season: 2,
  episodesOut: 3,
  newestOn: "2026-12-31",
  finishedOn: "2026-02-24",
};
const render = (...items: Partial<NewSeason>[]) =>
  renderToStaticMarkup(
    <NewSeasons today="2027-01-02" items={items.map((other) => ({ ...item, ...other }))} />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("NewSeasons", () => {
  it("says what is new, and offers to resume or to skip it", () => {
    const html = render({});
    expect(text(html)).toContain("Season 2 has started3 episodes out · 2 days ago");
    expect(text(html)).toContain("You finished it on Feb 24, 2026");
    expect(html).toContain('href="/title/db-arcane?season=2&amp;type=TV"');
    expect(html).toContain('aria-label="Resume Arcane"');
    expect(html).toContain('aria-label="Skip season 2 of Arcane"');
  });

  it.each([
    [{ episodesOut: 1 }, "1 episode out"],
    [{ episodesOut: null }, "More of season 2 is out2 days ago"],
    [{ finishedOn: "2027-01-01" }, "You finished it yesterday"],
    [{ finishedOn: "2026-12-30" }, "You finished it 3 days ago"],
  ])("finds the words for %j", (changes, expected) =>
    expect(text(render(changes))).toContain(expected),
  );

  it("leaves out when it was finished if that is not known", () =>
    expect(render({ finishedOn: null })).not.toContain("You finished it"));

  it("does not number the seasons of AniList, which has a title for each", () => {
    const html = render({ externalSource: "anilist", type: "ANIME", season: 1 });
    expect(html).toContain("There is more to watch");
    expect(html).toContain('aria-label="Skip the new episodes of Arcane"');
    expect(text(html)).not.toMatch(/season 1/i);
  });

  it("is not there without anything to ask", () => expect(render()).toBe(""));
});
