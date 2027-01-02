import { formatMediaType } from "@/lib/utils/format";
import type { CalendarDay, CalendarEntry } from "./calendar";

/** How long an episode blocks in the calendar. Only anime has times, and nobody knows its length. */
const LENGTH = "PT30M";

/** How often a calendar app should ask again. The dates themselves are refreshed once a day. */
const ASK_AGAIN_AFTER = "PT6H";

const MAX_LINE_BYTES = 75;

/** Text may not end its line, or the title of a film could write its own events. */
const escapeText = (text: string) =>
  text
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\r\n|[\n\r\u2028\u2029]/g, "\\n")
    .replace(/\p{Cc}/gu, "");

/** Breaks a line that is too long. The next one starts with a space then, which does not count. */
function fold(line: string): string {
  let folded = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > MAX_LINE_BYTES) {
      folded += "\r\n ";
      bytes = 1;
    }
    folded += char;
    bytes += size;
  }
  return folded;
}

/** "20261231" or "20261231T163000Z" */
const writeDate = (day: string) => day.replaceAll("-", "");
const writeMoment = (iso: string) => `${iso.slice(0, 19).replace(/[-:]/g, "")}Z`;

const nextDay = (day: string) =>
  new Date(Date.parse(day) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

function describeEntry({ title, type, season, firstEpisode, lastEpisode }: CalendarEntry) {
  if (firstEpisode === 0) return `${title} (${formatMediaType(type)})`;
  const episodes = firstEpisode === lastEpisode ? firstEpisode : `${firstEpisode}–${lastEpisode}`;
  return `${title} S${season} E${episodes}`;
}

/** The days of the calendar as an iCalendar file (RFC 5545), which every calendar app can read. */
export function writeCalendarFile(days: CalendarDay[], origin: string | null, now: Date): string {
  const madeAt = writeMoment(now.toISOString());
  const events = days.flatMap(({ day, entries }) =>
    entries.flatMap((entry) => {
      const link = origin && `${origin}${entry.href}`;
      return [
        "BEGIN:VEVENT",
        // Stays the same when the date changes, so the app moves the event.
        `UID:${entry.id.replaceAll(":", "-")}@akshelf`,
        `DTSTAMP:${madeAt}`,
        ...(entry.airsAt
          ? [`DTSTART:${writeMoment(entry.airsAt)}`, `DURATION:${LENGTH}`]
          : [
              `DTSTART;VALUE=DATE:${writeDate(day)}`,
              `DTEND;VALUE=DATE:${writeDate(nextDay(day))}`,
            ]),
        `SUMMARY:${escapeText(describeEntry(entry))}`,
        // Some apps show the one, some the other.
        ...(link ? [`URL:${link}`, `DESCRIPTION:${escapeText(link)}`] : []),
        // The owner is still free at that time.
        "TRANSP:TRANSPARENT",
        "END:VEVENT",
      ];
    }),
  );
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AkShelf//Releases//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "NAME:AkShelf",
    "X-WR-CALNAME:AkShelf",
    `REFRESH-INTERVAL;VALUE=DURATION:${ASK_AGAIN_AFTER}`,
    `X-PUBLISHED-TTL:${ASK_AGAIN_AFTER}`,
    ...events,
    "END:VCALENDAR",
  ]
    .map((line) => `${fold(line)}\r\n`)
    .join("");
}
