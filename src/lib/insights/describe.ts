import { formatRating, plural } from "@/lib/utils/format";
import type { Review, Slide } from "./review";

type Cast = Extract<Slide, { kind: "cast" }>;

// A formatter is slow to make but quick to use. A day is the same everywhere, so it is read in UTC.
const longDay = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
const dayOfYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});
const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

/** "Thursday, December 31, 2026" */
export const nameDay = (day: string) => longDay.format(new Date(day));

/** "3 films and 1 episode", without the one that there is none of */
export const nameViewings = (films: number, episodes: number) =>
  [films > 0 && plural(films, "film"), episodes > 0 && plural(episodes, "episode")]
    .filter(Boolean)
    .join(" and ");

/** "2 h 5 min" */
export const nameMinutes = (minutes: number) =>
  [minutes >= 60 && `${Math.floor(minutes / 60)} h`, minutes % 60 > 0 && `${minutes % 60} min`]
    .filter(Boolean)
    .join(" ");

/** "That is 13 days and 1 hour without a break." */
export function inDays(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days === 0) return "Less than one whole day.";
  const rest = hours % 24 ? ` and ${plural(hours % 24, "hour")}` : "";
  return `That is ${plural(days, "day")}${rest} without a break.`;
}

/** "S1 E1–3, 5 (4 episodes)", from numbers that are in order */
export function nameEpisodes(season: number | null, episodes: number[]): string {
  const runs: [first: number, last: number][] = [];
  for (const episode of episodes) {
    const run = runs.at(-1);
    if (run?.[1] === episode - 1) run[1] = episode;
    else runs.push([episode, episode]);
  }
  const numbers = runs
    .map(([first, last]) => (first === last ? first : `${first}–${last}`))
    .join(", ");
  const count = episodes.length > 1 ? ` (${plural(episodes.length, "episode")})` : "";
  return `${season === 0 ? "Special " : `S${season} E`}${numbers}${count}`;
}

/** A year with no more titles than this has a story of its own. */
export const FEW = 4;
const fewNames = ["No", "One", "Two", "Three", "Four"];

/** "December 31" */
export const nameDayOfYear = (day: string) => dayOfYear.format(new Date(day));

export const shareOf = (count: number, all: number) => {
  const percent = (count / all) * 100;
  return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
};

/** "It began with Alien on June 1." */
const nameEdge = (verb: string, { title, day }: { title: string; day: string }) =>
  `${verb} with ${title} on ${nameDayOfYear(day)}`;

/** "You watched it 2 times, first on June 1." or "9 episodes, from October 2 to October 10." */
function nameOnly({ isFilm, viewings, rating, firstDay, lastDay }: Cast["titles"][number]) {
  const from = nameDayOfYear(firstDay);
  const when = firstDay === lastDay ? `on ${from}` : `from ${from} to ${nameDayOfYear(lastDay)}`;
  const film =
    viewings > 1 ? `You watched it ${viewings} times, ${when}.` : `You watched it ${when}.`;
  return [
    isFilm ? film : `${plural(viewings, "episode")}, ${when}.`,
    rating !== null && `You gave it ${formatRating(rating)}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** What a slide of the Year in Review says. A screen reader gets the same words. */
export function tellSlide(
  slide: Slide,
  { year, isOver }: Pick<Review, "year" | "isOver">,
): { eyebrow: string; headline: string; detail: string } {
  const was = isOver ? "was" : "is";
  switch (slide.kind) {
    case "opening":
      return {
        eyebrow: "Year in Review",
        headline: `Your ${year}`,
        detail: !isOver
          ? `${plural(slide.titles, "title")} so far, and the year goes on.`
          : slide.titles > FEW
            ? `${plural(slide.titles, "title")}. This is how your year went.`
            : `${fewNames[slide.titles]} ${slide.titles === 1 ? "title had this year to itself" : "titles had this year to themselves"}.`,
      };
    case "time": {
      const { films, episodes } = slide.withoutLength;
      const more = slide.more ?? 0;
      const hours = Math.round(Math.abs(more) / 60);
      return {
        eyebrow: "Time",
        headline: `You watched for ${nameMinutes(slide.minutes)}`,
        detail: [
          inDays(slide.minutes),
          hours > 0 &&
            `${plural(hours, "hour")} ${more > 0 ? "more" : "less"} than in ${year - 1}.`,
          films + episodes > 0 &&
            `The length of ${nameViewings(films, episodes)} is not known and is missing here.`,
        ]
          .filter(Boolean)
          .join(" "),
      };
    }
    case "counts":
      return {
        eyebrow: "Films and episodes",
        headline: nameViewings(slide.films, slide.episodes),
        detail: "",
      };
    case "cast": {
      const { titles } = slide;
      if (titles.length === 1)
        return { eyebrow: "The cast", headline: titles[0].title, detail: nameOnly(titles[0]) };
      const [first] = titles;
      const last = titles.reduce((a, b) => (b.lastDay > a.lastDay ? b : a));
      return {
        eyebrow: "The cast",
        headline: isOver ? "The chosen few" : "The chosen few, so far",
        detail: [
          nameEdge("It began", { ...first, day: first.firstDay }),
          isOver && last.id !== first.id && nameEdge("ended", { ...last, day: last.lastDay }),
        ]
          .filter(Boolean)
          .join(", and ")
          .concat("."),
      };
    }
    case "edges": {
      const { first, last } = slide;
      return {
        eyebrow: "From the start",
        headline: `It began with ${first.title}`,
        detail: last
          ? `That was on ${nameDayOfYear(first.day)}. On ${nameDayOfYear(last.day)}, it ended with ${last.title}.`
          : `That was on ${nameDayOfYear(first.day)}.`,
      };
    }
    case "months": {
      const { best, bestDay } = slide;
      const isBusyDay = bestDay.films + bestDay.episodes > 1;
      return {
        eyebrow: "Busiest month",
        headline: `${monthName.format(new Date(best.month))} ${was} your month`,
        detail: [
          `${nameViewings(best.films, best.episodes)}.`,
          isBusyDay &&
            `Your biggest day ${was} ${nameDayOfYear(bestDay.day)}, with ${nameViewings(bestDay.films, bestDay.episodes)}.`,
        ]
          .filter(Boolean)
          .join(" "),
      };
    }
    case "series": {
      const [top, second] = slide.series;
      const isAlone = top.episodes > (second?.episodes ?? 0);
      return {
        eyebrow: "Series",
        headline: `${top.title} kept you company`,
        detail: `${plural(top.episodes, "episode")}${second && isAlone ? ", more than of any other series" : ""}.`,
      };
    }
    case "genres": {
      const [top] = slide.genres;
      return {
        eyebrow: "Genres",
        headline: `${top.name} ${was} your genre`,
        detail: `It is in ${shareOf(top.titles, slide.titles)} of what you watched.`,
      };
    }
    case "ratings": {
      const [top, second] = slide.best;
      const ties = slide.best.filter(({ rating }) => rating === top.rating).length;
      return {
        eyebrow: "Your favourites",
        headline: ties > 1 ? "You could not choose just one" : `Nothing beat ${top.title}`,
        detail: [
          `You gave ${ties > 1 ? "them" : "it"} ${formatRating(top.rating)}.`,
          second && ties === 1 && `Next came ${second.title}, with ${formatRating(second.rating)}.`,
        ]
          .filter(Boolean)
          .join(" "),
      };
    }
    case "streak":
      return {
        eyebrow: "Longest streak",
        headline: `${plural(slide.days, "day")} in a row`,
        detail: `From ${nameDayOfYear(slide.from)} to ${nameDayOfYear(slide.to)}, you watched something every day.`,
      };
    case "closing":
      return {
        eyebrow: "The credits",
        headline: isOver ? `That was your ${year}` : `That is your ${year} so far`,
        detail: isOver && slide.titles <= FEW ? "It does not take many to make a good year." : "",
      };
  }
}
