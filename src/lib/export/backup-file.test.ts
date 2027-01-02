import { describe, expect, it } from "vitest";
import { readBackupFile } from "./backup-file";

/** A file as version 1.0.0 and 1.1.0 saved it. */
const oldBackup = {
  app: "AkShelf",
  version: "1.0.0",
  schemaVersion: 1,
  exportedAt: "2026-10-16T12:00:00.000Z",
  user: { id: "u1", email: "owner@akshelf.local" },
  stats: { totalTitles: 1, totalEpisodes: 0, totalHistory: 0 },
  titles: [
    {
      title: "Inception",
      type: "MOVIE",
      year: 2010,
      genres: ["Action"],
      externalSource: "tmdb",
      externalId: "27205",
      status: "WATCHED",
      rating: 9.5,
      watchedAt: "2026-10-02T00:00:00.000Z",
    },
  ],
  episodes: [],
  history: [],
};
const read = (changes: object) => readBackupFile(JSON.stringify({ ...oldBackup, ...changes }));
const readTitle = (changes: object) => read({ titles: [{ ...oldBackup.titles[0], ...changes }] });

describe("readBackupFile", () => {
  it("accepts backups from earlier versions", () => {
    const result = read({});
    expect(result).toMatchObject({
      ok: true,
      data: { otherTitles: [], titles: [{ seasons: [] }] },
    });
  });

  it("accepts lengths, which earlier versions did not save", () => {
    expect(readTitle({ runtime: 148, isFilm: null })).toMatchObject({
      ok: true,
      data: { titles: [{ runtime: 148, isFilm: null }] },
    });
    expect(readTitle({ runtime: -1 }).ok).toBe(false);
  });

  it("accepts every rating that the app can save", () => {
    expect(readTitle({ rating: 0 }).ok).toBe(true);
    expect(readTitle({ rating: 10 }).ok).toBe(true);
    expect(readTitle({ rating: null }).ok).toBe(true);
    expect(readTitle({ rating: 11 }).ok).toBe(false);
  });

  it("tells a foreign file, a damaged backup and a newer one apart", () => {
    for (const text of ["", "not json", '{"app":"AkShelf","titles":[']) {
      expect(readBackupFile(text)).toMatchObject({ error: expect.stringContaining("be read") });
    }
    for (const text of ["null", "[]", "42", '{"app":"Other"}']) {
      expect(readBackupFile(text)).toMatchObject({
        error: expect.stringContaining("not an AkShelf backup"),
      });
    }
    expect(read({ schemaVersion: 3 })).toMatchObject({ error: expect.stringContaining("newer") });
    expect(readTitle({ status: "SEEN" })).toMatchObject({
      error: expect.stringContaining("titles.0.status"),
    });
  });

  it("reads notes, tags and rewatches, and refuses what the app itself would not save", () => {
    const readNew = (changes: object, tags: object[] = []) =>
      read({ schemaVersion: 2, tags, titles: [{ ...oldBackup.titles[0], ...changes }] });
    expect(
      readNew(
        {
          note: " ",
          tags: ["  Rainy \n day"],
          rewatches: [{ watchedAt: null, rating: null }],
        },
        [
          { name: "Rainy day", color: "blue" },
          { name: "Later", color: "a colour of a later version" },
        ],
      ),
    ).toMatchObject({
      data: {
        titles: [{ note: null, tags: ["Rainy day"], rewatches: [{ watchedAt: null }] }],
        tags: [{ color: "blue" }, { color: null }],
      },
    });
    for (const [changes, where] of [
      [{ note: "x".repeat(5001) }, "titles.0.note"],
      [{ tags: ["x".repeat(41)] }, "titles.0.tags.0"],
      [{ tags: ["\u200b"] }, "titles.0.tags.0"],
      [{ rewatches: [{ watchedAt: "soon" }] }, "titles.0.rewatches.0.watchedAt"],
      [{ rewatches: [{ watchedAt: null, rating: 11 }] }, "titles.0.rewatches.0.rating"],
    ] as const) {
      expect(readNew(changes)).toMatchObject({ error: expect.stringContaining(where) });
    }
  });

  it("refuses dates that the database cannot store", () => {
    expect(readTitle({ watchedAt: "yesterday" })).toMatchObject({
      error: expect.stringContaining("titles.0.watchedAt"),
    });
  });
});
