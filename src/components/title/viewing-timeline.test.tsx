import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ViewingTimeline, type ViewingTimelineProps } from "./viewing-timeline";

vi.mock("@/actions/rewatches", () => ({
  logRewatchAction: vi.fn(),
  removeRewatchAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const render = (props: Partial<ViewingTimelineProps>) =>
  renderToStaticMarkup(
    <ViewingTimeline
      source="tmdb"
      id="603"
      titleName="The Matrix"
      hasFirstWatch
      firstWatchedAt="2024-05-03T00:00:00.000Z"
      rewatches={[]}
      {...props}
    />,
  );

describe("ViewingTimeline", () => {
  it("offers to log a rewatch of something that was watched once", () => {
    const html = render({});
    expect(html).toContain("Watched once");
    expect(html).toContain("Log a rewatch");
    expect(html).not.toContain("<ol");
  });

  it("shows every viewing with its date, its rating and the time between them", () => {
    const html = render({
      rewatches: [
        { id: "a", day: "2025-12-12", rating: 9.5 },
        { id: "b", day: null, rating: null },
      ],
    });
    expect(html).toContain("Watched 3 times");
    expect(html).toMatch(
      /May 3, 2024.*First watch.*1 year 7 months later.*Dec 12, 2025.*Rewatch.*9\.5.*Date unknown/,
    );
    expect(html).toContain('aria-label="Remove the rewatch: Dec 12, 2025"');
    // The first watch can only be changed with the date fields.
    expect(html.match(/Remove the rewatch/g)).toHaveLength(2);
  });

  it("knows a first watch without a date", () => {
    const html = render({
      firstWatchedAt: null,
      rewatches: [{ id: "a", day: "2025-12-12", rating: null }],
    });
    expect(html).toMatch(/Date unknown.*First watch.*Dec 12, 2025/);
    expect(html).not.toContain("later");
  });

  it("shows nothing for a title that was never watched, but never hides a rewatch", () => {
    expect(render({ hasFirstWatch: false, firstWatchedAt: null })).toBe("");
    const html = render({
      hasFirstWatch: false,
      firstWatchedAt: null,
      rewatches: [{ id: "a", day: "2025-12-12", rating: null }],
    });
    expect(html).toContain("Dec 12, 2025");
    expect(html).not.toContain("First watch");
    expect(html).not.toContain("Log a rewatch");
  });
});
