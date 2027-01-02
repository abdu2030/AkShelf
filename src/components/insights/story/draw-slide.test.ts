import { beforeAll, describe, expect, it, vi } from "vitest";
import { tellSlide } from "@/lib/insights/describe";
import type { Review, Slide } from "@/lib/insights/review";
import { factsOf, marksOf } from "./contents";
import { drawSlide, HEIGHT, postersOf, WIDTH, type Ink } from "./draw-slide";

const ink = Object.fromEntries(
  [
    ...["family", "primary", "secondary", "muted", "accent"],
    ...["badge", "onBadge", "surface", "film", "episode"],
  ].map((name) => [name, name]),
) as unknown as Ink;

/** Writes down where every text is, as a real canvas would place it. A letter is 0.6 wide. */
function record(slide: Slide, review: Partial<Review> = {}, image?: HTMLImageElement) {
  const texts: { text: string; left: number; right: number; y: number; isTurned: boolean }[] = [];
  let at = { x: 0, y: 0, scale: 1, isTurned: false };
  const before: (typeof at)[] = [];
  const own = {
    font: "",
    textAlign: "left",
    save: () => before.push({ ...at }),
    restore: () => (at = before.pop()!),
    translate: (x: number, y: number) =>
      (at = { ...at, x: at.x + x * at.scale, y: at.y + y * at.scale }),
    scale: (factor: number) => (at = { ...at, scale: at.scale * factor }),
    rotate: () => (at = { ...at, isTurned: true }),
    measureText: (text: string) => ({
      width: text.length * parseFloat(own.font.split(" ")[1]) * 0.6,
    }),
    fillText: (text: string, x: number, y: number) => {
      const width = own.measureText(text).width;
      const left = x - { left: 0, center: width / 2, right: width }[own.textAlign]!;
      const place = (value: number) => at.x + value * at.scale;
      const { isTurned } = at;
      texts.push({
        text,
        left: place(left),
        right: place(left + width),
        y: at.y + y * at.scale,
        isTurned,
      });
    },
    drawImage: vi.fn(),
  };
  const nothing = () => ({ addColorStop: () => undefined });
  const context = new Proxy(own, {
    get: (target, name) => (name in target ? target[name as keyof typeof own] : nothing),
  });
  drawSlide(
    context as unknown as CanvasRenderingContext2D,
    slide,
    { year: 2026, isOver: true, slides: [slide], ...review },
    { ink, pictures: new Map(image && postersOf(slide).map((address) => [address, image])) },
  );
  expect(before).toEqual([]);
  return { texts, drawImage: own.drawImage };
}

beforeAll(() => vi.stubGlobal("Path2D", class {}));

/** As some series based on light novels have */
const long =
  "The Clerk of a Very Small Library Was Sent to Another World With All of Her Books, and Now the Dragons There Will Not Stop Asking Her What They Should Read Next, So She Opens a Shop";
const title = (id: string, name = long) => ({ id, title: name, posterUrl: `/${id}.jpg` });
const few = ["a", "b", "c", "d"].map((id) => ({
  ...title(id),
  ...{
    isFilm: id !== "b",
    viewings: 1234,
    rating: 9,
    firstDay: "2026-09-30",
    lastDay: "2026-11-30",
  },
}));
const months = Array.from({ length: 12 }, (_, index) => ({
  month: `2026-${String(index + 1).padStart(2, "0")}`,
  films: index,
  episodes: 1000,
  isToCome: false,
}));

/** The most that each kind of slide has to hold */
const slides: Slide[] = [
  { kind: "opening", titles: 1234, posters: few },
  { kind: "time", minutes: 525_599, withoutLength: { films: 12, episodes: 3456 }, more: -99_999 },
  { kind: "counts", films: 1234, episodes: 12_345 },
  { kind: "cast", titles: few },
  { kind: "cast", titles: few.slice(0, 1) },
  {
    kind: "edges",
    first: { ...few[0], day: "2026-01-01" },
    last: { ...few[1], day: "2026-12-31" },
  },
  {
    kind: "months",
    months,
    best: months[11],
    bestDay: { day: "2026-09-30", films: 123, episodes: 456 },
  },
  { kind: "series", series: [...few, title("e")].map((one) => ({ ...one, episodes: 1234 })) },
  {
    kind: "genres",
    genres: ["Science Fiction", "Action", "Adventure", "Supernatural", "Dark Fantasy"].map(
      (name) => ({ name, titles: 99 }),
    ),
    titles: 100,
  },
  { kind: "ratings", best: [...few, title("e")].map((one) => ({ ...one, rating: 9.9 })) },
  { kind: "streak", days: 365, from: "2026-01-01", to: "2026-12-31" },
  {
    kind: "closing",
    titles: 3,
    minutes: 525_599,
    films: 1234,
    episodes: 12_345,
    streak: 365,
    genre: "Action & Adventure",
    series: long,
    best: long,
    posters: few,
  },
];

describe("the image of a slide", () => {
  it.each(slides.map((slide) => [slide.kind, slide] as const))(
    "has every word of the slide, and stays inside: %s",
    (_, slide) => {
      const { texts } = record(slide);
      for (const { text, left, right, y, isTurned } of texts) {
        if (isTurned) continue;
        expect(left, text).toBeGreaterThanOrEqual(40);
        expect(right, text).toBeLessThanOrEqual(WIDTH - 40);
        expect(y, text).toBeGreaterThan(140);
        expect(y, text).toBeLessThan(HEIGHT - 84);
      }
      // Nothing is so low that it is behind the name of the app.
      const [name] = texts.filter(({ text }) => text === "AkShelf");
      for (const { text, y } of texts)
        if (text !== "AkShelf") expect(y, text).toBeLessThan(name.y - 40);

      const all = texts.map(({ text }) => text).join(" ");
      expect(all).toContain("2026");
      const { detail } = tellSlide(slide, { year: 2026, isOver: true });
      expect(all).toContain(detail);
    },
  );

  it("draws a poster that came, and the name of a title without one", () => {
    const [cast] = slides.filter(({ kind }) => kind === "cast");
    const image = { naturalWidth: 500, naturalHeight: 700 } as HTMLImageElement;
    expect(record(cast, {}, image).drawImage).toHaveBeenCalledTimes(4);
    const without = record(cast);
    expect(without.drawImage).not.toHaveBeenCalled();
    expect(without.texts.filter(({ text }) => text.startsWith("The Clerk")).length).toBe(8);
  });

  it("loads each poster once, and none that is missing", () => {
    const [a, b] = few;
    const posters = [a, b, { ...a, id: "z" }, { ...b, posterUrl: null }];
    expect(postersOf({ kind: "opening", titles: 4, posters })).toEqual(["/a.jpg", "/b.jpg"]);
    expect(postersOf({ kind: "counts", films: 1, episodes: 0 })).toEqual([]);
  });
});

describe("the contents of a slide", () => {
  it("has a mark for everything, and at least one for what is rare", () => {
    expect(marksOf({ kind: "counts", films: 1, episodes: 2 })).toEqual({
      unit: 1,
      marks: ["film", "episode", "episode"],
    });
    const { unit, marks } = marksOf({ kind: "counts", films: 1, episodes: 1000 });
    expect(unit).toBe(5);
    expect(marks.filter((mark) => mark === "film")).toHaveLength(1);
    expect(marks).toHaveLength(201);
  });

  it("leaves out what is zero", () => {
    const closing = slides.at(-1) as Extract<Slide, { kind: "closing" }>;
    const quiet = { ...closing, minutes: 59, films: 1, episodes: 0, streak: 1 };
    expect(factsOf({ ...quiet, genre: null, series: null, best: null })).toEqual([["Films", "1"]]);
  });
});
