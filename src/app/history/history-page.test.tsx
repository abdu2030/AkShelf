import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="app-shell">{children}</div>
  ),
}));

const mocks = vi.hoisted(() => ({ auth: vi.fn(), readDay: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/insights/day", () => ({ readDay: mocks.readDay }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));

import type { WatchedEntry } from "@/lib/insights/day";
import HistoryPage from "./page";

const open = async (day?: string) =>
  renderToStaticMarkup(await HistoryPage({ searchParams: Promise.resolve({ day }) }));

describe("HistoryPage", () => {
  beforeEach(() => {
    mocks.auth.mockReset().mockResolvedValue(null);
    mocks.readDay.mockReset();
  });

  it("renders page title, filter chips, and history feed", async () => {
    const html = await open();

    expect(html).toContain("History");
    expect(html).toContain("Chronological activity log");
    expect(html).toContain("All");
    expect(html).toContain("Movies");
    expect(html).toContain("TV");
    expect(html).toContain("Anime");
    expect(html).not.toContain("Milestones");
  });

  describe("of a day", () => {
    const entry: WatchedEntry = {
      titleId: "t1",
      title: "Dark",
      type: "TV",
      posterUrl: null,
      isFilm: false,
      rewatchId: null,
      season: 1,
      episodes: [1, 2, 3],
      minutes: 105,
      withoutLength: 1,
      time: "7:42 PM",
    };
    const film = { ...entry, titleId: "t2", title: "Heat", type: "MOVIE" as const, isFilm: true };
    const show = async (entries: WatchedEntry[]) => {
      mocks.auth.mockResolvedValue({ user: { id: "owner" } });
      mocks.readDay.mockResolvedValue({ entries });
      return open("2026-12-31");
    };

    it("lists what was watched, and adds it up", async () => {
      const html = await show([
        entry,
        { ...film, season: null, episodes: [], minutes: 170, withoutLength: 0, rewatchId: "w1" },
      ]);
      expect(mocks.readDay).toHaveBeenCalledWith("owner", "2026-12-31");
      const text = html.replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ");
      expect(text).toContain("Thursday, December 31, 2026");
      expect(text).toContain("1 film and 3 episodes, 4 h 35 min, 1 of unknown length");
      expect(text).toContain("Dark S1 E1–3 (3 episodes) TV Show 1 h 45 min 7:42 PM");
      expect(text).toContain("Heat Movie 2 h 50 min Rewatch");
      expect(html).toContain('href="/title/db-t1?type=TV"');
      expect(html).toContain('href="/insights?year=2026&amp;day=2026-12-31"');
    });

    it("says so if there was nothing", async () => {
      expect(await show([])).toContain("You watched nothing on this day");
    });

    it("asks for the password first, and comes back", async () => {
      await expect(open("2026-12-31")).rejects.toThrow(
        "to /login?callbackUrl=%2Fhistory%3Fday%3D2026-12-31",
      );
    });

    it.each(["2026-02-30", "yesterday", ""])("is everything if there is no day %s", async (day) => {
      expect(await open(day)).toContain("Chronological activity log");
      expect(mocks.readDay).not.toHaveBeenCalled();
    });
  });
});
