import { plural } from "@/lib/utils/format";

// A formatter is slow to make but quick to use. A day is the same everywhere, so it is read in UTC.
const longDay = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });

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
