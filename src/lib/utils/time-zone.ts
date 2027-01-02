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

/** Names a time zone the way people do, e.g. "Addis Ababa (GMT+3)". */
export function describeTimeZone(timeZone: string, at: Date): string {
  const city = timeZone.split("/").at(-1)!.replaceAll("_", " ");
  const offset = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")?.value;
  return offset && city !== "UTC" ? `${city} (${offset})` : city;
}
