import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SearchResultItem } from "@/app/api/search/route";
import { mergeTitleResults, namesCommand, PaletteBody } from "./command-palette";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/layout/theme", () => ({
  useTheme: () => ({ theme: "dark", resolvedTheme: "dark", setTheme: vi.fn() }),
}));

const item = (title: string) => ({ id: title, title }) as SearchResultItem;
const names = (items: SearchResultItem[]) => items.map((title) => title.title);

describe("CommandPalette", () => {
  it("opens with every page and action listed and the first one selected", () => {
    const html = renderToStaticMarkup(<PaletteBody onClose={() => {}} />);

    for (const label of ["Home", "My Library", "Watchlist", "History", "Settings"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Switch to light theme");
    expect(html).toContain("Download JSON backup");
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
  });

  it("ties the text field to the selected option for screen readers", () => {
    const html = renderToStaticMarkup(<PaletteBody onClose={() => {}} />);
    const activeId = html.match(/aria-activedescendant="([^"]+)"/)?.[1];

    expect(html).toContain('role="combobox"');
    expect(activeId).toBeTruthy();
    expect(html).toContain(`id="${activeId}"`);
  });

  it("recognises a page by its name without getting in the way of titles", () => {
    expect(namesCommand("watchlist", "Watchl")).toBe(true);
    expect(namesCommand("settings", "settings")).toBe(true);
    // "The" and "Dark" start titles far more often than they ask for the theme
    expect(namesCommand("theme", "the")).toBe(false);
    expect(namesCommand("theme", "dark")).toBe(false);
    expect(namesCommand("home", "home alone")).toBe(false);
  });

  it("puts titles from the shelf before other results and keeps the list short", () => {
    const others = ["Dune 1", "Dune 2", "Dune 3", "Dune 4", "Dune 5", "Dune 6"].map(item);

    expect(names(mergeTitleResults([item("Children of Dune")], others, "dune"))).toEqual([
      "Children of Dune",
      ...names(others).slice(0, 5),
    ]);
    expect(mergeTitleResults([], [], "dune")).toEqual([]);
  });

  it("never lets shelf titles that only mention the query push out the one that was typed", () => {
    const mentions = ["Alien", "Heat", "Seven", "Fargo", "Ran", "Tron"].map(item);

    expect(
      names(mergeTitleResults([...mentions, item("Dark Matter"), item("Dark")], [], "dark")),
    ).toEqual(["Dark", "Dark Matter", "Alien", "Heat", "Seven", "Fargo"]);
    // Not on the shelf, so the answer to "Did I watch this?" is no, and it must be visible.
    expect(names(mergeTitleResults(mentions, [item("Dark")], "dark"))[0]).toBe("Dark");
  });
});
