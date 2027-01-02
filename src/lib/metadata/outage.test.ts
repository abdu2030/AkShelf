import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerInTime, answerWithin, describeOutage, isMissingTitle } from "./outage";

describe("answerWithin", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const after = <T>(ms: number, value: T) =>
    new Promise<T>((resolve) => setTimeout(resolve, ms, value));

  it("gives the answer, or nothing once it takes too long", async () => {
    const inTime = answerWithin(100, after(99, "here"));
    const tooLate = answerWithin(100, after(101, "here"));
    await vi.advanceTimersByTimeAsync(200);
    expect(await inTime).toBe("here");
    expect(await tooLate).toBeUndefined();
  });

  it("fails like the work does, but not after it has been given up", async () => {
    await expect(answerWithin(100, Promise.reject(new Error("away")))).rejects.toThrow("away");
    const late = answerWithin(
      100,
      after(200, null).then(() => Promise.reject(new Error("away"))),
    );
    await vi.advanceTimersByTimeAsync(300);
    expect(await late).toBeUndefined();
    // Nothing keeps the server busy afterwards
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("answerInTime", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** How long a page waits for work that takes `ms`, or never ends. */
  const waitFor = async (ms: number, source: "tmdb" | "anilist" = "tmdb", error?: Error) => {
    const start = Date.now();
    let waited = -1;
    const work = new Promise<string>((resolve, reject) => {
      if (ms < Infinity) setTimeout(() => (error ? reject(error) : resolve("here")), ms);
    });
    const done = () => (waited = Date.now() - start);
    answerInTime(source, work).then(done, done);
    await vi.advanceTimersByTimeAsync(5000);
    return waited;
  };

  it("waits less for a catalogue that did not answer before, until it is back", async () => {
    expect(await waitFor(2000)).toBe(2000);
    expect(await waitFor(Infinity)).toBe(3000);
    expect(await waitFor(Infinity)).toBe(1000);
    // The other one is not away
    expect(await waitFor(2000, "anilist")).toBe(2000);
    // Too late for this page, but it is back
    expect(await waitFor(1500)).toBe(1000);
    expect(await waitFor(2000)).toBe(2000);
  });

  it("counts a failure as away, but not a title that does not exist", async () => {
    await waitFor(10, "tmdb", new Error("fetch failed"));
    expect(await waitFor(2000)).toBe(1000);
    await waitFor(10, "tmdb", new Error("TMDB error (404): Not found"));
    expect(await waitFor(2000)).toBe(2000);
  });
});

describe("isMissingTitle", () => {
  it("tells a title that does not exist from a catalogue that is away", () => {
    for (const message of [
      "TMDB error (404): The resource you requested could not be found.",
      "AniList error (404): Not Found.",
      "TMDB request failed with status 404",
    ]) {
      expect(isMissingTitle(new Error(message))).toBe(true);
    }
    for (const message of [
      "fetch failed",
      "Operation timed out after 10000ms",
      "TMDB request failed with status 503",
      "TMDB API credentials are not configured",
    ]) {
      expect(isMissingTitle(new Error(message))).toBe(false);
    }
  });
});

describe("describeOutage", () => {
  it("names who is away and what is missing because of it", () => {
    expect(describeOutage([])).toBe("");
    expect(describeOutage(["tmdb"])).toMatch(/^TMDB is not .*movies and TV shows may be missing/);
    expect(describeOutage(["anilist"])).toMatch(/^AniList is not .*anime may be missing/);
    expect(describeOutage(["tmdb", "anilist"])).toMatch(/only your shelf was searched/);
  });
});
