/** Whether this is a time zone that dates can be shown in, such as "Africa/Addis_Ababa". */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The day and the time of a moment in a time zone: "2026-12-31" and "7:30 PM". */
export function clockIn(timeZone: string) {
  // Swedish dates look like this, and a formatter is slow to make but quick to use.
  const day = new Intl.DateTimeFormat("sv", { dateStyle: "short", timeZone });
  const time = new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone });
  return { day: (at: Date) => day.format(at), time: (at: Date) => time.format(at) };
}

const QUARTER = 15 * 60;
const WEEK = 7 * 24 * 60 * 60;
/** No moment was saved with its time before AkShelf existed. */
const FIRST_MOMENT = Date.UTC(2020, 0, 1) / 1000;

/**
 * How far a time zone is ahead of UTC, and since when, both in seconds: for the database, which may
 * not know the zone by the name that the browser gives it. The first entry also fits all time before.
 */
export function offsetsOf(timeZone: string, until: Date): { since: number; offset: number }[] {
  const format = new Intl.DateTimeFormat("sv", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone,
  });
  const offsetAt = (at: number) =>
    Date.parse(`${format.format(at * 1000).replace(" ", "T")}Z`) / 1000 - at;

  const offsets = [{ since: FIRST_MOMENT, offset: offsetAt(FIRST_MOMENT) }];
  const end = until.getTime() / 1000;
  for (let week = FIRST_MOMENT; week < end; week += WEEK) {
    const { offset } = offsets.at(-1)!;
    if (offsetAt(week + WEEK) === offset) continue;
    // Clocks are changed at a full quarter of an hour. Halve the week until it is found.
    let [before, after] = [week, week + WEEK];
    while (after - before > QUARTER) {
      const middle = before + Math.floor((after - before) / QUARTER / 2) * QUARTER;
      if (offsetAt(middle) === offset) before = middle;
      else after = middle;
    }
    offsets.push({ since: after, offset: offsetAt(after) });
  }
  return offsets;
}

/** Names a time zone the way people do, e.g. "Addis Ababa (GMT+3)". */
export function describeTimeZone(timeZone: string, at: Date): string {
  const city = timeZone.split("/").at(-1)!.replaceAll("_", " ");
  const offset = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")?.value;
  return offset && city !== "UTC" ? `${city} (${offset})` : city;
}
