import type { CalendarEntry } from "@/lib/releases/calendar";
import { formatEpisodePosition } from "@/lib/utils/format";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A day is the same everywhere, so it is read and written in UTC. */
export const writeDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(day).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

export const writeMonth = (month: string) =>
  writeDay(`${month}-01`, { month: "long", year: "numeric" });

export function describeDay(day: string, today: string) {
  const distance = (Date.parse(day) - Date.parse(today)) / DAY_MS;
  const date = writeDay(day, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
  });
  if (distance === 0) return { heading: "Today", detail: date };
  if (distance === 1) return { heading: "Tomorrow", detail: date };
  if (distance === -1) return { heading: "Yesterday", detail: date };
  return {
    heading: date,
    detail: distance > 0 ? `In ${distance} days` : `${-distance} days ago`,
  };
}

export function describeEpisodes({ season, firstEpisode, lastEpisode }: CalendarEntry) {
  if (firstEpisode === 0) return "Movie";
  const first = formatEpisodePosition(season, firstEpisode);
  if (firstEpisode === lastEpisode) return first;
  return `${first}–${lastEpisode} (${lastEpisode - firstEpisode + 1} episodes)`;
}
