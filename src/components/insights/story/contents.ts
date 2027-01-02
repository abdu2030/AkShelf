import type { Slide } from "@/lib/insights/review";
import { formatNumber, plural } from "@/lib/utils/format";

type Of<Kind extends Slide["kind"]> = Extract<Slide, { kind: Kind }>;

/** More marks than these would be too small to see one. */
const MARKS = 240;
const UNITS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

/** A mark for every film and episode, or for every few if there are many */
export function marksOf({ films, episodes }: Of<"counts">) {
  const unit = UNITS.find((size) => (films + episodes) / size <= MARKS) ?? UNITS.at(-1)!;
  const marksFor = (count: number) => (count > 0 ? Math.max(1, Math.round(count / unit)) : 0);
  return {
    unit,
    marks: [
      ...Array<"film">(marksFor(films)).fill("film"),
      ...Array<"episode">(marksFor(episodes)).fill("episode"),
    ],
  };
}

/** The year on a few cards. What is zero or not known has none. */
export function factsOf(slide: Of<"closing">): [name: string, value: string][] {
  const facts: [name: string, value: string | null | false][] = [
    ["Hours", slide.minutes >= 60 && formatNumber(Math.floor(slide.minutes / 60))],
    ["Films", slide.films > 0 && formatNumber(slide.films)],
    ["Episodes", slide.episodes > 0 && formatNumber(slide.episodes)],
    ["Longest streak", slide.streak > 1 && plural(slide.streak, "day")],
    ["Genre", slide.genre],
    ["Most watched series", slide.series],
    ["Highest rated", slide.best],
  ];
  return facts.filter((fact): fact is [string, string] => !!fact[1]);
}
