import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CalendarLinkSettings, type CalendarLinkState } from "./calendar-link-settings";

vi.mock("@/actions/calendar", () => ({
  makeCalendarLinkAction: vi.fn(),
  removeCalendarLinkAction: vi.fn(),
}));

const render = (state: CalendarLinkState) =>
  renderToStaticMarkup(<CalendarLinkSettings state={state} />);

describe("<CalendarLinkSettings />", () => {
  it("offers to make a link", () => {
    const html = render({ status: "off" });
    expect(html).toContain("Make a link");
    expect(html).not.toContain("Turn off");
  });

  it("says since when it is on and whether it is used, and can end it", () => {
    const on = { status: "on", madeAt: "2027-01-02T12:00:00.000Z" } as const;
    const used = render({ ...on, lastRead: "2 hours ago" });
    expect(used).toContain('dateTime="2027-01-02T12:00:00.000Z"');
    expect(used).toContain("A calendar app last used it 2 hours ago.");
    expect(used).toContain("Make a new link");
    expect(used).toContain("Turn off");
    expect(render({ ...on, lastRead: null })).toContain("No calendar app has used it yet.");
  });

  it("offers nothing while the database is away", () => {
    const html = render({ status: "unavailable" });
    expect(html).toContain("cannot be reached");
    expect(html).not.toContain("<button");
  });
});
