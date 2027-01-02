import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/actions/tracking", () => ({
  toggleEpisodeProgressAction: vi.fn(),
  undoProgressAction: vi.fn(),
}));

import type { OutNowItem } from "@/lib/releases/out-now";
import { OutNowStrip } from "./out-now-strip";

const item: OutNowItem = {
  id: "severance",
  externalSource: "tmdb",
  externalId: "95396",
  title: "Severance",
  type: "TV",
  posterUrl: null,
  season: 3,
  episode: 4,
  airedOn: "2027-01-01",
  count: 3,
  isNew: true,
};
const render = (...items: Partial<OutNowItem>[]) =>
  renderToStaticMarkup(
    <OutNowStrip today="2027-01-02" items={items.map((other) => ({ ...item, ...other }))} />,
  );

describe("OutNowStrip", () => {
  it("shows the next episode, which leads to its season, and a button for it", () => {
    const html = render({});
    expect(html).toContain('href="/title/db-severance?season=3&amp;type=TV"');
    expect(html).toContain("S3 E4");
    expect(html).toContain("3 episodes out");
    expect(html).toContain(">New<");
    expect(html).toContain('aria-label="Mark S3 E4 of Severance as watched" aria-disabled="false"');
  });

  it.each([
    ["2027-01-02", ">Today<"],
    ["2027-01-01", ">Yesterday<"],
    ["2026-12-27", ">6 days ago<"],
    ["2026-12-26", ">Dec 26, 2026<"],
  ])("says when %s was", (airedOn, expected) => expect(render({ airedOn })).toContain(expected));

  it("leaves out what is not known", () => {
    const html = render({ airedOn: null, count: null, isNew: false });
    expect(html).not.toContain("<time");
    expect(html).not.toContain("null");
    expect(html).toContain("More episodes out");
    expect(html).not.toContain(">New<");
  });

  it("counts one episode without an s", () =>
    expect(render({ count: 1 })).toContain("1 episode out"));

  it("is not there without anything to show", () => expect(render()).toBe(""));
});
