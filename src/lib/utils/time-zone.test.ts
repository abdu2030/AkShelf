import { describe, expect, it } from "vitest";
import { clockIn, describeTimeZone, isTimeZone, offsetsOf } from "./time-zone";

/** Browsers put a narrow space before AM and PM. */
const plain = (text: string) => text.replaceAll(/\s/g, " ");

describe("isTimeZone", () => {
  it.each(["UTC", "Africa/Addis_Ababa", "America/Argentina/Buenos_Aires", "Asia/Calcutta"])(
    "knows %s",
    (zone) => expect(isTimeZone(zone)).toBe(true),
  );

  it.each([
    undefined,
    null,
    3,
    {},
    "",
    "Mars/Olympus",
    "Etc/Unknown",
    "UTC; DROP",
    "x".repeat(999),
  ])("refuses %s", (zone) => expect(isTimeZone(zone)).toBe(false));
});

describe("clockIn", () => {
  const at = new Date("2027-01-04T16:30:00Z");

  it.each([
    ["Asia/Tokyo", "2027-01-05", "1:30 AM"],
    ["Africa/Addis_Ababa", "2027-01-04", "7:30 PM"],
    ["Asia/Kolkata", "2027-01-04", "10:00 PM"],
    ["Pacific/Kiritimati", "2027-01-05", "6:30 AM"],
    ["Pacific/Pago_Pago", "2027-01-04", "5:30 AM"],
  ])("reads the day and the time in %s", (zone, day, time) => {
    const clock = clockIn(zone);
    expect(clock.day(at)).toBe(day);
    expect(plain(clock.time(at))).toBe(time);
  });

  it("follows the change to summer time", () => {
    const clock = clockIn("America/New_York");
    // The clock goes from 1:59 to 3:00 in between
    expect(plain(clock.time(new Date("2027-03-14T06:30:00Z")))).toBe("1:30 AM");
    expect(plain(clock.time(new Date("2027-03-14T07:30:00Z")))).toBe("3:30 AM");
    expect(clock.day(new Date("2027-03-15T03:30:00Z"))).toBe("2027-03-14");
    expect(clock.day(new Date("2027-03-15T04:30:00Z"))).toBe("2027-03-15");
  });
});

it("names a time zone", () => {
  const at = new Date("2027-01-04T16:30:00Z");
  expect(describeTimeZone("Africa/Addis_Ababa", at)).toBe("Addis Ababa (GMT+3)");
  expect(describeTimeZone("America/Argentina/Buenos_Aires", at)).toBe("Buenos Aires (GMT-3)");
  expect(describeTimeZone("UTC", at)).toBe("UTC");
});

describe("offsetsOf", () => {
  const until = new Date("2027-01-04T16:30:00Z");

  it("has one entry for a place that never changes its clocks", () =>
    expect(offsetsOf("Africa/Addis_Ababa", until)).toEqual([
      { since: Date.UTC(2020, 0, 1) / 1000, offset: 3 * 3600 },
    ]));

  it("finds the moment when the clocks change", () =>
    expect(offsetsOf("Europe/Berlin", new Date("2020-12-31T00:00:00Z"))).toEqual([
      { since: Date.UTC(2020, 0, 1) / 1000, offset: 3600 },
      { since: Date.parse("2020-03-29T01:00:00Z") / 1000, offset: 7200 },
      { since: Date.parse("2020-10-25T01:00:00Z") / 1000, offset: 3600 },
    ]));

  // Half hours, quarters, half an hour of summer time, and a break of it in Ramadan
  it.each([
    "UTC",
    "Asia/Calcutta",
    "Asia/Katmandu",
    "America/New_York",
    "Australia/Lord_Howe",
    "Africa/Casablanca",
    "Pacific/Chatham",
  ])("names the same days as the clock: %s", (zone) => {
    const offsets = offsetsOf(zone, until);
    const clock = clockIn(zone);
    for (let at = Date.UTC(2020, 0, 1); at <= until.getTime(); at += 5 * 3600 * 1000 + 60_000) {
      const { offset } = offsets.findLast(({ since }) => since * 1000 <= at)!;
      expect(new Date(at + offset * 1000).toISOString().slice(0, 10)).toBe(clock.day(new Date(at)));
    }
  });
});
