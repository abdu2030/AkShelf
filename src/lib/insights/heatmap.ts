import { addDays, addMonths, monthOf, moveByKey, weekday } from "@/lib/releases/month";

/** The days that the heatmap shows, both included. */
export interface Span {
  from: string;
  to: string;
}

/** A year, or the twelve months until today. */
export const spanOf = (year: number | null, today: string): Span =>
  year === null
    ? { from: addDays(addMonths(today, -12), 1), to: today }
    : { from: `${year}-01-01`, to: `${year}-12-31` };

export const isIn = ({ from, to }: Span, day: string) => from <= day && day <= to;

/** The weeks from Sunday to Saturday, with null for the days before and after. */
export function weeksIn(span: Span): (string | null)[][] {
  const weeks: (string | null)[][] = [];
  for (let start = addDays(span.from, -weekday(span.from)); start <= span.to;) {
    weeks.push(
      Array.from({ length: 7 }, (_, index) => addDays(start, index)).map((day) =>
        isIn(span, day) ? day : null,
      ),
    );
    start = addDays(start, 7);
  }
  return weeks;
}

/** The months above the weeks, and how many weeks begin in each. */
export function monthsOver(weeks: (string | null)[][]): { month: string; weeks: number }[] {
  const months: { month: string; weeks: number }[] = [];
  for (const week of weeks) {
    const month = monthOf(week.find((day) => day !== null)!);
    const last = months.at(-1);
    if (last?.month === month) last.weeks += 1;
    else months.push({ month, weeks: 1 });
  }
  return months;
}

/** The same steps in every year, so that a colour always means the same. */
export const steps = [
  { from: 1, name: "1" },
  { from: 2, name: "2–3" },
  { from: 4, name: "4–6" },
  { from: 7, name: "7 or more" },
];

/** 0 for a day without anything, and 1 to 4 for the steps */
export const levelOf = (count: number) => steps.filter(({ from }) => count >= from).length;

/**
 * Where a key leads from a day, or null if it is not for moving or leads out. The days of a week are
 * below each other, so it is turned by 90 degrees compared to a month.
 */
export function moveInHeatmap(key: string, day: string, { from, to }: Span): string | null {
  if (key === "Home") return from;
  if (key === "End") return to;
  const days = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
  const next = key in days ? addDays(day, days[key as keyof typeof days]) : moveByKey(key, day);
  return next && isIn({ from, to }, next) ? next : null;
}
