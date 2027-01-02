import { describe, expect, it } from "vitest";
import type { CalendarEntry } from "./calendar";
import { writeCalendarFile } from "./calendar-file";

const entry: CalendarEntry = {
  id: "t1:3:4",
  href: "/title/tmdb:95396?type=TV",
  title: "Severance",
  type: "TV",
  posterUrl: null,
  season: 3,
  firstEpisode: 4,
  lastEpisode: 4,
  airsAt: null,
  time: null,
};
const now = new Date("2027-01-02T09:30:15.123Z");
const write = (changes: Partial<CalendarEntry> = {}, origin: string | null = null) =>
  writeCalendarFile([{ day: "2026-12-31", entries: [{ ...entry, ...changes }] }], origin, now);

/** The lines as a calendar app reads them. */
const read = (file: string) => file.replaceAll("\r\n ", "").split("\r\n");

describe("writeCalendarFile", () => {
  it("writes a whole day if no time is known", () => {
    const lines = read(write());
    expect(lines.slice(0, 2)).toEqual(["BEGIN:VCALENDAR", "VERSION:2.0"]);
    expect(lines.slice(lines.indexOf("BEGIN:VEVENT"))).toEqual([
      "BEGIN:VEVENT",
      "UID:t1-3-4@akshelf",
      "DTSTAMP:20270102T093015Z",
      "DTSTART;VALUE=DATE:20261231",
      "DTEND;VALUE=DATE:20270101",
      "SUMMARY:Severance S3 E4",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ]);
  });

  it("writes a time in UTC, which the app shows where its user is", () => {
    const lines = read(write({ airsAt: "2026-12-31T16:30:00.000Z" }));
    expect(lines).toContain("DTSTART:20261231T163000Z");
    expect(lines).toContain("DURATION:PT30M");
    expect(lines.join()).not.toContain("VALUE=DATE:");
  });

  it.each([
    [{ lastEpisode: 10 }, "SUMMARY:Severance S3 E4–10"],
    [
      { title: "Dune", type: "MOVIE" as const, season: 0, firstEpisode: 0, lastEpisode: 0 },
      "SUMMARY:Dune (Movie)",
    ],
  ])("names what comes out: %j", (changes, expected) =>
    expect(read(write(changes))).toContain(expected),
  );

  it("leads to the title, if its address is known", () => {
    const lines = read(write({}, "https://shelf.example"));
    expect(lines).toContain("URL:https://shelf.example/title/tmdb:95396?type=TV");
    expect(lines).toContain("DESCRIPTION:https://shelf.example/title/tmdb:95396?type=TV");
  });

  it("does not let a title write its own lines", () => {
    const title = "A, B; C\\D\r\nEND:VEVENT\nX\u0007";
    const lines = read(write({ title }));
    expect(lines).toContain("SUMMARY:A\\, B\\; C\\\\D\\nEND:VEVENT\\nX S3 E4");
    expect(lines.filter((line) => line === "END:VEVENT")).toHaveLength(1);
  });

  it("breaks long lines after 75 bytes, and never within a character", () => {
    const title = "葬送のフリーレン 👨‍👩‍👧 é".repeat(12);
    const file = write({ title });
    for (const line of file.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(file).not.toContain("\uFFFD");
    expect(read(file)).toContain(`SUMMARY:${title} S3 E4`);
  });

  it("is a calendar without anything to show as well", () => {
    const file = writeCalendarFile([], null, now);
    expect(file.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(file.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(file).not.toContain("VEVENT");
  });
});
