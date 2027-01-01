/** A rewatch. The first watch is not one of these: it is the watch date of the shelf entry. */
export interface Rewatch {
  id: string;
  /** A calendar day such as "2026-12-31", or null if it is not known. */
  day: string | null;
  rating: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The watch date of a shelf entry after its status or its episodes changed. Only the date fields
 * change an older one: who ticks a series off again, or marks a film as unwatched to see it once
 * more, still watched it for the first time back then. A date of the last 24 hours may come from a
 * slip that is being undone, so that one follows the change.
 */
export function keepOldDate(
  saved: Date | null | undefined,
  next: Date | null,
  now = new Date(),
): Date | null {
  return saved && now.getTime() - saved.getTime() > DAY_MS ? saved : next;
}

/** In the order of their dates. Those without one come last. */
export const sortRewatches = (rewatches: Rewatch[]) =>
  rewatches.toSorted((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999"));

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** How long after one day another one is, e.g. "1 year 7 months later". */
export function describeGap(from: string, to: string): string {
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
  if (days < 0) return "";
  if (days === 0) return "Same day";
  if (days < 14) return `${count(days, "day")} later`;

  const [[y1, m1, d1], [y2, m2, d2]] = [from, to].map((day) => day.split("-").map(Number));
  const months = (y2 - y1) * 12 + m2 - m1 - (d2 < d1 ? 1 : 0);
  if (months < 1) return `${count(Math.floor(days / 7), "week")} later`;
  const parts = [
    months >= 12 && count(Math.floor(months / 12), "year"),
    months % 12 > 0 && count(months % 12, "month"),
  ];
  return `${parts.filter(Boolean).join(" ")} later`;
}
