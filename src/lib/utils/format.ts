// A formatter is slow to make but quick to use, and `toLocaleString` makes one every time.
const numbers = new Intl.NumberFormat("en-US");

/** Such as "1,200" */
export const formatNumber = (count: number): string => numbers.format(count);

const shortNumbers = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Such as "950" or "1.2K", where there is no room for more */
export const formatShortNumber = (count: number): string => shortNumbers.format(count);

/** Such as "1 title" or "1,200 titles" */
export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/**
 * Formats a 1-10 rating into a display string.
 */
export function formatRating(rating: number | null | undefined): string {
  if (rating === null || rating === undefined) {
    return "Unrated";
  }
  return `${rating.toFixed(1).replace(/\.0$/, "")}/10`;
}

/**
 * Calculates episode completion percentage (0 - 100).
 */
export function calculateProgressPercentage(
  watchedEpisodes: number,
  totalEpisodes: number,
): number {
  if (!totalEpisodes || totalEpisodes <= 0) {
    return 0;
  }
  const clamped = Math.max(0, Math.min(watchedEpisodes, totalEpisodes));
  return Math.round((clamped / totalEpisodes) * 100);
}

/**
 * Formats MediaType enum into human-friendly label.
 */
export function formatMediaType(type: "MOVIE" | "TV" | "ANIME"): string {
  switch (type) {
    case "MOVIE":
      return "Movie";
    case "TV":
      return "TV Show";
    case "ANIME":
      return "Anime";
    default:
      return type;
  }
}

/**
 * Formats season and episode into S1 E4 or Ep 4 display string.
 */
export function formatEpisodePosition(season?: number | null, episode?: number | null): string {
  if (
    season !== undefined &&
    season !== null &&
    season > 0 &&
    episode !== undefined &&
    episode !== null &&
    episode > 0
  ) {
    return `S${season} E${episode}`;
  }
  if (episode !== undefined && episode !== null && episode > 0) {
    return `Ep ${episode}`;
  }
  return "";
}

/**
 * The calendar day of a moment where the reader is, as "2026-12-31". The fields for dates save a day
 * without a time, as midnight in UTC: it is that day everywhere.
 */
export function toDay(date: Date | string): string {
  const d = new Date(date);
  const isDay = d.getTime() % (24 * 60 * 60 * 1000) === 0;
  const local = new Date(d.getTime() - (isDay ? 0 : d.getTimezoneOffset() * 60_000));
  return local.toISOString().slice(0, 10);
}

/** Formats a calendar day, e.g. "Dec 31, 2026". */
export function formatDay(day: string): string {
  return new Date(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Formats a Date or date string into human-friendly representation (Spec P14).
 * e.g., 'Oct 9, 2026', 'Today', or 'Yesterday'.
 */
export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";

  const day = toDay(d);
  const diffDays = (Date.parse(toDay(new Date())) - Date.parse(day)) / (1000 * 60 * 60 * 24);

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";

  return formatDay(day);
}

/**
 * Formats how long ago something was, e.g. '2 hours ago'.
 */
export function formatAgo(date: Date): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  const ago = new Intl.RelativeTimeFormat("en");
  if (minutes < 6) return "just now";
  if (minutes < 60) return ago.format(-minutes, "minute");
  if (minutes < 24 * 60) return ago.format(-Math.floor(minutes / 60), "hour");
  return ago.format(-Math.floor(minutes / (24 * 60)), "day");
}

/**
 * Converts a Date or date string into YYYY-MM-DD format for HTML date inputs.
 */
export function toDateInputValue(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  return toDay(d);
}
