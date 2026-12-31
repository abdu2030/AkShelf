import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LibraryView } from "./library-view";
import { MediaCardProps } from "@/components/title/media-card";

let query = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="app-shell">{children}</div>
  ),
}));

describe("LibraryView Component", () => {
  const sampleItems: MediaCardProps[] = [
    {
      id: "title-1",
      title: "Attack on Titan",
      mediaType: "ANIME",
      status: "WATCHED",
      rating: 9.5,
      year: 2013,
      addedAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-03-01T00:00:00Z",
    },
    {
      id: "title-2",
      title: "Inception",
      mediaType: "MOVIE",
      status: "WATCHING",
      rating: 8.8,
      year: 2010,
      addedAt: "2026-02-01T00:00:00Z",
      updatedAt: "2026-03-15T00:00:00Z",
    },
  ];

  beforeEach(() => {
    query = "";
  });

  it("applies the filters and sort order from the address bar", () => {
    query = "status=WATCHED";
    const watched = renderToStaticMarkup(<LibraryView initialItems={sampleItems} />);
    expect(watched).toContain("Attack on Titan");
    expect(watched).not.toContain("Inception");

    query = "sort=rating-asc";
    const lowestFirst = renderToStaticMarkup(<LibraryView initialItems={sampleItems} />);
    expect(lowestFirst.indexOf("Inception")).toBeLessThan(lowestFirst.indexOf("Attack on Titan"));
  });

  it("shows only the titles with the tag in the address, however it is spelled", () => {
    const tags = [
      { name: "Cosy", color: "teal" as const, itemIds: ["title-2"] },
      { name: "Epic", color: null, itemIds: ["title-1", "title-2"] },
    ];
    const render = (next: string) => {
      query = next;
      return renderToStaticMarkup(<LibraryView initialItems={sampleItems} tags={tags} />);
    };

    const cosy = render("tag=cosy");
    expect(cosy).toContain("Inception");
    expect(cosy).not.toContain("Attack on Titan");
    expect(cosy).toMatch(/aria-pressed="true"[^>]*title="Cosy"/);
    expect(cosy).toContain("Reset filters");

    expect(render("tag=Epic&type=ANIME")).not.toContain("Inception");
    expect(render("")).toMatch(/title="Cosy".*title="Epic"/);
  });

  it("says when no title has the tag of an old link, or when other filters hide them", () => {
    const tags = [{ name: "Cosy", color: null, itemIds: ["title-2"] }];
    query = "tag=<b>Gone</b>";
    const gone = renderToStaticMarkup(<LibraryView initialItems={sampleItems} tags={tags} />);
    expect(gone).toContain("No title is tagged “&lt;b&gt;Gone&lt;/b&gt;”");
    expect(gone).not.toContain("Inception");

    query = "tag=Cosy&type=ANIME";
    const hidden = renderToStaticMarkup(<LibraryView initialItems={sampleItems} tags={tags} />);
    expect(hidden).toContain("Nothing here is tagged “Cosy”");
    expect(hidden).toContain("Show everything with this tag");
  });

  it("folds a long list of tags, but always shows the selected one", () => {
    const tags = Array.from({ length: 30 }, (_, i) => ({
      name: `Tag ${i}`,
      color: null,
      itemIds: ["title-1"],
    }));
    query = "tag=Tag 25";
    const html = renderToStaticMarkup(<LibraryView initialItems={sampleItems} tags={tags} />);
    expect(html).toContain('title="Tag 9"');
    expect(html).not.toContain('title="Tag 10"');
    expect(html).toContain('title="Tag 25"');
    expect(html).toContain("All 30 tags");
  });

  it("has no row for tags when there are none", () => {
    expect(renderToStaticMarkup(<LibraryView initialItems={sampleItems} />)).not.toContain(
      "Filter by tag",
    );
  });

  it("renders library header, title counts, and media grid", () => {
    const html = renderToStaticMarkup(<LibraryView initialItems={sampleItems} />);

    expect(html).toContain("My Library");
    expect(html).toContain('data-testid="library-header"');
    expect(html).toContain('data-testid="library-sort"');
    expect(html).toContain("Attack on Titan");
    expect(html).toContain("Inception");
  });

  it("renders empty state when initial items list is empty", () => {
    const html = renderToStaticMarkup(<LibraryView initialItems={[]} />);

    expect(html).toContain('data-testid="library-empty-state"');
    expect(html).toContain("Nothing on your shelf yet");
  });
});
