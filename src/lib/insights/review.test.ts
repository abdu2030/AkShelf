import { describe, expect, it } from "vitest";
import type { Activity, Viewings } from "./activity";
import { tellSlide } from "./describe";
import { tellYear, type Slide, type YearTitle } from "./review";

const viewings = (day: string, minutes: number, changes: Partial<Viewings> = {}): Viewings => ({
  isFilm: true,
  isRewatch: false,
  day,
  count: 1,
  minutes,
  withoutLength: 0,
  ...changes,
});
const title = (name: string, changes: Partial<YearTitle> = {}): YearTitle => ({
  id: name,
  title: name,
  posterUrl: `/${name}.jpg`,
  isFilm: true,
  viewings: 1,
  rating: null,
  firstDay: "2026-05-01",
  lastDay: "2026-05-01",
  firstAt: new Date("2026-05-01"),
  lastAt: new Date("2026-05-01"),
  ...changes,
});
const activity = (...all: Viewings[]): Activity => ({
  timeZone: null,
  today: "2027-01-02",
  viewings: all,
  untickedSeries: [],
  titles: [],
});
const tell = (slides: Slide[], kind: Slide["kind"], isOver = true) =>
  tellSlide(
    slides.find((slide) => slide.kind === kind)!,
    { year: 2026, isOver },
  );

describe("tellYear", () => {
  it("has a story for a year with a single film", () => {
    const { slides } = tellYear(activity(viewings("2026-05-01", 90)), [title("Heat")], 2026);
    expect(slides.map(({ kind }) => kind)).toEqual([
      "opening",
      "time",
      "counts",
      "cast",
      "closing",
    ]);
    expect(tell(slides, "opening").detail).toBe("One title had this year to itself.");
    expect(tell(slides, "counts").headline).toBe("1 film");
    expect(tell(slides, "cast")).toMatchObject({
      headline: "Heat",
      detail: "You watched it on May 1.",
    });
    // It was named already, so it is not the best one of all as well.
    expect(slides.at(-1)).toMatchObject({ best: null, series: null, genre: null });
  });

  it("shows each of a few titles once, and does not compare them with each other", () => {
    const few = [
      title("Dark", { isFilm: false, viewings: 9, rating: 9, lastDay: "2026-10-10" }),
      title("Alien", { firstDay: "2026-03-14", firstAt: new Date("2026-03-14") }),
      title("Heat", { rating: 8, lastDay: "2026-06-01" }),
    ];
    const kinds = (titles: YearTitle[]) =>
      tellYear(activity(viewings("2026-05-01", 90)), titles, 2026).slides.map(({ kind }) => kind);
    expect(kinds(few)).toEqual(["opening", "time", "counts", "cast", "ratings", "closing"]);
    const { slides } = tellYear(activity(viewings("2026-05-01", 90)), few, 2026);
    expect(tell(slides, "opening").detail).toBe("Three titles had this year to themselves.");
    expect(tell(slides, "cast")).toMatchObject({
      headline: "The chosen few",
      detail: "It began with Alien on March 14, and ended with Dark on October 10.",
    });
    expect(tell(slides, "cast", false)).toMatchObject({
      headline: "The chosen few, so far",
      detail: "It began with Alien on March 14.",
    });
    expect(tell(slides, "closing").detail).toBe("It does not take many to make a good year.");
    expect(tell(slides, "closing", false).detail).toBe("");

    const many = [...few, title("Up"), title("Jaws")];
    expect(kinds(many)).toEqual([
      ...["opening", "time", "counts", "edges", "series", "ratings", "closing"],
    ]);
  });

  it("names a busiest month only if that was busy", () => {
    const slidesOf = (...all: Viewings[]) =>
      tellYear(activity(...all), [title("Heat")], 2026).slides;
    const [may, june] = [viewings("2026-05-01", 90), viewings("2026-06-01", 90)];
    expect(slidesOf(may, june).some(({ kind }) => kind === "months")).toBe(false);
    const slides = slidesOf(may, viewings("2026-05-02", 90), viewings("2026-05-03", 90), june);
    // No day was bigger than the others.
    expect(tell(slides, "months").detail).toBe("3 films.");
    const twice = viewings("2026-05-02", 180, { count: 2 });
    expect(tell(slidesOf(may, twice, june), "months").detail).toBe(
      "3 films. Your biggest day was May 2, with 2 films.",
    );
  });

  it("compares the time only if every length is known", () => {
    const more = (...all: Viewings[]) => {
      const { slides } = tellYear(activity(...all), [title("Heat")], 2026);
      return tell(slides, "time").detail;
    };
    const before = viewings("2025-03-01", 300);
    expect(more(viewings("2026-05-01", 90), before)).toBe(
      "Less than one whole day. 4 hours less than in 2025.",
    );
    expect(more(viewings("2026-05-01", 3000), before)).toBe(
      "That is 2 days and 2 hours without a break. 45 hours more than in 2025.",
    );
    expect(more(viewings("2026-05-01", 90))).toBe("Less than one whole day.");
    expect(more(viewings("2026-05-01", 90, { count: 2, withoutLength: 1 }), before)).toBe(
      "Less than one whole day. The length of 1 film is not known and is missing here.",
    );
  });

  it("starts with the earliest day, also if that has no time", () => {
    const titles = [
      // On January 2 in Nairobi, but still on January 1 in UTC
      title("Late", { firstDay: "2026-01-02", firstAt: new Date("2026-01-01T22:00:00Z") }),
      title("Early", { firstDay: "2026-01-01", firstAt: new Date("2026-01-01T23:00:00Z") }),
      ...["A", "B", "C"].map((name) => title(name)),
    ];
    const { slides } = tellYear(activity(viewings("2026-01-01", 90)), titles, 2026);
    expect(tell(slides, "edges").headline).toBe("It began with Early");
  });

  it("shows the posters of the best titles first, each once, and none that is missing", () => {
    const titles = [
      title("Seen"),
      title("Missing", { rating: 10, posterUrl: null }),
      title("Good", { rating: 7 }),
      title("Series", { isFilm: false, viewings: 9 }),
      title("Great", { rating: 9, isFilm: false, viewings: 3 }),
    ];
    const [opening] = tellYear(activity(viewings("2026-05-01", 90)), titles, 2026).slides;
    expect(opening.kind === "opening" && opening.posters.map(({ id }) => id)).toEqual([
      "Great",
      "Good",
      "Series",
      "Seen",
    ]);
  });
});

describe("tellSlide", () => {
  it("tells how a single title was watched", () => {
    const only = (changes: Partial<YearTitle>) =>
      tell([{ kind: "cast", titles: [title("T", changes)] }], "cast").detail;
    expect(only({ rating: 9.5 })).toBe("You watched it on May 1. You gave it 9.5/10.");
    expect(only({ viewings: 2, lastDay: "2026-07-04" })).toBe(
      "You watched it 2 times, from May 1 to July 4.",
    );
    expect(only({ isFilm: false })).toBe("1 episode, on May 1.");
    expect(only({ isFilm: false, viewings: 12, lastDay: "2026-07-04" })).toBe(
      "12 episodes, from May 1 to July 4.",
    );
  });

  const best = (...ratings: number[]): Slide => ({
    kind: "ratings",
    best: ratings.map((rating, index) => ({ ...title(`T${index}`), rating })),
  });

  it("does not name one favourite if there are several", () => {
    expect(tell([best(9.5, 9)], "ratings")).toMatchObject({
      headline: "Nothing beat T0",
      detail: "You gave it 9.5/10. Next came T1, with 9/10.",
    });
    expect(tell([best(10)], "ratings").detail).toBe("You gave it 10/10.");
    expect(tell([best(10, 10, 8)], "ratings")).toMatchObject({
      headline: "You could not choose just one",
      detail: "You gave them 10/10.",
    });
  });

  it("does not say that a series was ahead if another one was as long", () => {
    const series = (...counts: number[]): Slide => ({
      kind: "series",
      series: counts.map((episodes, index) => ({ ...title(`T${index}`), episodes })),
    });
    expect(tell([series(9, 2)], "series").detail).toBe(
      "9 episodes, more than of any other series.",
    );
    expect(tell([series(9, 9)], "series").detail).toBe("9 episodes.");
    expect(tell([series(9)], "series").detail).toBe("9 episodes.");
  });

  it("speaks of a year that goes on as such", () => {
    const genres: Slide = { kind: "genres", genres: [{ name: "Drama", titles: 2 }], titles: 3 };
    expect(tell([genres], "genres")).toMatchObject({
      headline: "Drama was your genre",
      detail: "It is in 67% of what you watched.",
    });
    expect(tell([genres], "genres", false).headline).toBe("Drama is your genre");
    const opening: Slide = { kind: "opening", titles: 2, posters: [] };
    expect(tell([opening], "opening", false).detail).toBe("2 titles so far, and the year goes on.");
  });
});
