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
