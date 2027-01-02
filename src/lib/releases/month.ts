/** Days are written like "2026-12-31" and months like "2026-12", and counted in UTC. */

const DAY_MS = 24 * 60 * 60 * 1000;
const write = (time: number) => new Date(time).toISOString().slice(0, 10);

export const yearOf = (day: string) => Number(day.slice(0, 4));
export const monthOf = (day: string) => day.slice(0, 7);

/** Whether a text from outside is a day that exists. */
export function isRealDay(text: string): boolean {
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && write(time) === text;
}

export const addDays = (day: string, count: number) => write(Date.parse(day) + count * DAY_MS);

/** The same date in another month, or the last one if that month is shorter. */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const lastDate = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return write(Date.UTC(year, month - 1 + count, Math.min(date, lastDate)));
}

export const weekday = (day: string) => new Date(day).getUTCDay();

/** The weeks of a month from Sunday to Saturday, with null for the days of other months. */
export function weeksOf(month: string): (string | null)[][] {
  const first = addDays(`${month}-01`, -weekday(`${month}-01`));
  const weeks: (string | null)[][] = [];
  for (let start = first; start <= `${month}-31`; start = addDays(start, 7)) {
    const week = Array.from({ length: 7 }, (_, index) => addDays(start, index));
    weeks.push(week.map((day) => (monthOf(day) === month ? day : null)));
  }
  return weeks;
}

/** Where a key leads from a day, as in other calendars, or null if it is not for moving. */
export function moveByKey(key: string, day: string): string | null {
  switch (key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "PageUp":
      return addMonths(day, -1);
    case "PageDown":
      return addMonths(day, 1);
    // The ends of the week, but not out of the month
    case "Home":
    case "End": {
      const week = weeksOf(monthOf(day)).find((days) => days.includes(day))!;
      const days = week.filter((other) => other !== null);
      return (key === "Home" ? days.at(0) : days.at(-1)) ?? null;
    }
    default:
      return null;
  }
}
