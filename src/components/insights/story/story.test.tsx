import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

// Its digits are only there to roll.
vi.mock("@/components/motion/rolling-number", () => ({
  RollingNumber: ({ value }: { value: string }) => <span>{value}</span>,
}));

import { Story } from "./story";

const poster = (id: string) => ({ id, title: `Title ${id}`, posterUrl: null });

it("has every slide on the page before React is there, and none is switched off", () => {
  const html = renderToStaticMarkup(
    <Story
      review={{
        year: 2026,
        isOver: true,
        slides: [
          { kind: "opening", titles: 300, posters: [] },
          {
            kind: "time",
            minutes: 72_061,
            withoutLength: { films: 0, episodes: 0 },
            more: null,
          },
          { kind: "counts", films: 2, episodes: 1200 },
          { kind: "ratings", best: [{ ...poster("a"), rating: 9.5 }] },
          {
            kind: "series",
            series: [
              { ...poster("b"), episodes: 1200 },
              { ...poster("c"), episodes: 1 },
            ],
          },
        ],
      }}
    />,
  );
  const text = html.replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ");
  expect(html.match(/<section/g)).toHaveLength(5);
  expect(html).not.toContain("inert");
  expect(text).toContain("Your 2026");
  expect(text).toContain("You watched for 1,201 hours and 1 minute");
  expect(text).toContain("2 films 1,200 episodes");
  // 1,202 would be too many marks, and two films are still one of them.
  expect(text).toContain("Each mark stands for 10.");
  expect(html.match(/data-kind="film" style/g)).toHaveLength(1);
  expect(html.match(/data-kind="episode" style/g)).toHaveLength(120);
  expect(text).toMatch(/Nothing beat Title a .*9\.5/);
  expect(text).toContain("1 Title b 1,200 episodes 2 Title c 1 episode");
  // It does not play before React is there.
  expect(html).toContain('data-playing="false"');
});
