import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { previewBackup, restoreBackup } from "./restore-service";
import type { ExportDataJson } from "./types";

type Row = Record<string, unknown>;
type Query = { where?: Row; data?: Row[] };

const fake = vi.hoisted(() => {
  const UNIQUE: Record<string, string[] | undefined> = {
    title: ["externalSource", "externalId"],
    season: ["titleId", "seasonNumber"],
    episode: ["seasonId", "episodeNumber"],
    userTitle: ["userId", "titleId"],
    userEpisode: ["userId", "episodeId"],
    watchHistory: undefined,
    watch: undefined,
    tag: ["userId", "name"],
    titleTag: ["userId", "titleId", "tagId"],
  };
  let nextId = 0;
  const rows: Record<string, Row[]> = {};
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([field, wanted]) => {
      const list = (wanted as { in?: unknown[] } | null)?.in;
      return list ? list.includes(row[field]) : row[field] === wanted;
    });
  /** Just enough of a database: rows, unique keys and rollback. */
  const table = (name: string) => ({
    findMany: async ({ where }: Query = {}) =>
      rows[name]
        .filter((row) => matches(row, where))
        .map((row) => ({ ...row, title: rows.title.find((title) => title.id === row.titleId) })),
    deleteMany: async ({ where }: Query) => {
      rows[name] = rows[name].filter((row) => !matches(row, where));
    },
    createMany: async ({ data = [], skipDuplicates }: Query & { skipDuplicates?: boolean }) => {
      for (const row of data) {
        const key = UNIQUE[name];
        if (key && rows[name].some((other) => key.every((field) => other[field] === row[field]))) {
          if (skipDuplicates) continue;
          throw new Error(`duplicate ${name}`);
        }
        rows[name].push({ id: `${name}-${++nextId}`, ...row });
      }
    },
  });
  /** Stands in for the one SQL statement that saves shelf entries, and ignores the lock. */
  const saveEntries = async (_sql: unknown, entries: { values?: unknown[] }) => {
    const FIELDS = ["id", "userId", "titleId", "status", "rating", "note", "startedAt"];
    FIELDS.push("watchedAt", "createdAt", "updatedAt");
    const values = [...(entries.values ?? [])];
    while (values.length > 0) {
      const cells = values.splice(0, FIELDS.length);
      const row: Row = Object.fromEntries(FIELDS.map((field, i) => [field, cells[i]]));
      const old = rows.userTitle.find(
        (other) => other.userId === row.userId && other.titleId === row.titleId,
      );
      if (old) Object.assign(old, row, { id: old.id, note: row.note ?? old.note });
      else rows.userTitle.push(row);
    }
  };
  const sameName = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase();
  /** Stands in for the two statements that save tags and put them on titles. */
  const saveTags = async (sql: string[], ...params: (string | { values: unknown[] })[]) => {
    const [userId] = params.filter((param) => typeof param === "string");
    const values = params.flatMap((param) => (typeof param === "string" ? [] : param.values));
    const changed: Row[] = [];
    while (values.length > 0) {
      if (sql[0].includes('"title_tags"')) {
        const [titleId, name] = values.splice(0, 2);
        const tag = rows.tag.find((row) => row.userId === userId && sameName(row.name, name))!;
        const link = { userId, titleId, tagId: tag.id };
        if (rows.titleTag.some((row) => matches(row, link))) continue;
        rows.titleTag.push(link);
        changed.push(tag);
      } else {
        const [id, name, color, createdAt] = values.splice(0, 4);
        const tag = rows.tag.find((row) => row.userId === userId && sameName(row.name, name));
        if (tag && (color === null || tag.color === color)) continue;
        if (tag) tag.color = color;
        else rows.tag.push({ id, userId, name, color, createdAt });
        changed.push(tag ?? { id });
      }
    }
    return changed.map(({ id }) => ({ id }));
  };
  const client: Record<string, unknown> = { $executeRaw: saveEntries, $queryRaw: saveTags };
  for (const name of Object.keys(UNIQUE)) client[name] = table(name);
  client.$transaction = async (work: (tx: unknown) => Promise<unknown>) => {
    const before = structuredClone(rows);
    try {
      return await work(client);
    } catch (error) {
      Object.assign(rows, before);
      throw error;
    }
  };
  return { client, rows, reset: () => Object.keys(UNIQUE).forEach((name) => (rows[name] = [])) };
});
vi.mock("@/lib/db", () => ({ prisma: fake.client }));

const show = { externalSource: "anilist", externalId: "154587" };
const removed = { externalSource: "tmdb", externalId: "1" };
const base = { genres: [], seasons: [], tags: [], rewatches: [] };

const backup = (): ExportDataJson => ({
  app: "AkShelf",
  version: "1.0.0",
  schemaVersion: 1,
  exportedAt: "2026-12-31T12:00:00.000Z",
  user: { email: "owner@akshelf.local" },
  stats: { totalTitles: 2, totalEpisodes: 2, totalHistory: 4 },
  titles: [
    {
      ...base,
      ...show,
      title: "Frieren",
      type: "ANIME",
      seasons: [{ seasonNumber: 1, name: "Season 1", episodeCount: 28 }],
      status: "WATCHING",
      rating: 9.5,
      startedAt: "2026-10-01T00:00:00.000Z",
      createdAt: "2026-10-01T10:00:00.000Z",
      updatedAt: "2026-10-05T10:00:00.000Z",
    },
    // Another provider with the same number is another title
    {
      ...base,
      externalSource: "tmdb",
      externalId: "154587",
      title: "A film",
      type: "MOVIE",
      status: "WATCHED",
    },
  ],
  otherTitles: [{ genres: [], seasons: [], ...removed, title: "Removed", type: "TV" }],
  tags: [],
  episodes: [1, 2].map((episodeNumber) => ({
    ...show,
    titleName: "Frieren",
    seasonNumber: 1,
    episodeNumber,
    episodeName: `Chapter ${episodeNumber}`,
    watchedAt: `2026-10-0${episodeNumber}T10:00:00.000Z`,
  })),
  history: [
    {
      ...show,
      titleName: "Frieren",
      action: "EPISODE_WATCHED",
      occurredAt: "2026-10-01T10:00:00.000Z",
      seasonNumber: 1,
      episodeNumber: 1,
    },
    // Watched and unwatched again, so the progress does not mention this episode
    {
      ...show,
      titleName: "Frieren",
      action: "EPISODE_UNWATCHED",
      occurredAt: "2026-10-03T10:00:00.000Z",
      seasonNumber: 2,
      episodeNumber: 7,
    },
    // Two equal entries are two events
    {
      ...removed,
      titleName: "Removed",
      action: "TITLE_REMOVED",
      occurredAt: "2026-10-04T10:00:00.000Z",
    },
    {
      ...removed,
      titleName: "Removed",
      action: "TITLE_REMOVED",
      occurredAt: "2026-10-04T10:00:00.000Z",
    },
  ],
});
const contents = () => structuredClone(fake.rows);

/** The same shelf in version 2, where the series has a note, two tags and three rewatches. */
const backup2 = (): ExportDataJson => {
  const data = backup();
  Object.assign(data.titles[0], {
    note: "Watch with subtitles",
    tags: ["Cosy", "Long"],
    rewatches: [
      { watchedAt: "2026-11-01T00:00:00.000Z", rating: 9 },
      // Two that say the same are two rewatches
      { watchedAt: null, rating: null },
      { watchedAt: null, rating: null },
    ],
  });
  return {
    ...data,
    version: "2.0.0",
    schemaVersion: 2,
    tags: [
      { name: "Cosy", color: "blue" },
      { name: "Long", color: null },
    ],
  };
};
const nothing = { titles: 0, episodes: 0, history: 0, tags: 0, rewatches: 0, skipped: 0 };
/** The names of the tags on the series. */
const seriesTags = () =>
  fake.rows.titleTag
    .filter((link) => link.titleId === fake.rows.title[0].id)
    .map((link) => fake.rows.tag.find((tag) => tag.id === link.tagId)?.name);

describe("restoreBackup", () => {
  beforeEach(() => fake.reset());

  it("fills an empty database with everything the backup holds", async () => {
    const summary = await restoreBackup("u1", backup());

    expect(summary).toEqual({ ...nothing, titles: 2, episodes: 2, history: 4 });
    const { title, userTitle, season, episode, userEpisode, watchHistory } = fake.rows;
    expect(title.map((row) => row.title)).toEqual(["Frieren", "A film", "Removed"]);
    // Not on the shelf before, so not on it now
    expect(userTitle).toHaveLength(2);
    expect(userTitle[0]).toMatchObject({
      userId: "u1",
      status: "WATCHING",
      rating: 9.5,
      createdAt: new Date("2026-10-01T10:00:00.000Z"),
      updatedAt: new Date("2026-10-05T10:00:00.000Z"),
    });
    expect(season.map((row) => [row.seasonNumber, row.episodeCount])).toEqual([
      [1, 28],
      [2, 0],
    ]);
    expect(episode.map((row) => [row.episodeNumber, row.name])).toEqual([
      [1, "Chapter 1"],
      [7, null],
      [2, "Chapter 2"],
    ]);
    expect(userEpisode).toHaveLength(2);
    expect(watchHistory.filter((row) => row.episodeId)).toHaveLength(2);
  });

  it("changes nothing the second time", async () => {
    await restoreBackup("u1", backup());
    const before = contents();

    expect(await restoreBackup("u1", backup())).toEqual(nothing);
    expect(contents()).toEqual(before);
  });

  it("brings back notes, tags and rewatches, once", async () => {
    expect(await restoreBackup("u1", backup2())).toMatchObject({
      titles: 2,
      tags: 2,
      rewatches: 3,
    });

    const { title, userTitle, tag, watch } = fake.rows;
    expect(userTitle[0].note).toBe("Watch with subtitles");
    expect(seriesTags()).toEqual(["Cosy", "Long"]);
    expect(tag.map(({ name, color }) => [name, color])).toEqual(
      expect.arrayContaining([
        ["Cosy", "blue"],
        ["Long", null],
      ]),
    );
    expect(watch.map(({ titleId, watchedAt, rating }) => [titleId, watchedAt, rating])).toEqual([
      [title[0].id, new Date("2026-11-01T00:00:00.000Z"), 9],
      [title[0].id, null, null],
      [title[0].id, null, null],
    ]);
    expect(watch.every((row) => row.isRewatch === true && row.userId === "u1")).toBe(true);

    const before = contents();
    expect(await restoreBackup("u1", backup2())).toEqual(nothing);
    expect(contents()).toEqual(before);
  });

  it("sets a note and a colour back, and keeps the notes, tags and rewatches of later", async () => {
    await restoreBackup("u1", backup2());
    fake.rows.userTitle[0].note = "Something else";
    fake.rows.userTitle[1].note = "Written later";
    Object.assign(
      fake.rows.tag.find((tag) => tag.name === "Cosy")!,
      { name: "cosy", color: "red" },
    );
    fake.rows.tag.find((tag) => tag.name === "Long")!.color = "green";
    fake.rows.tag.push({ id: "new", userId: "u1", name: "New", color: null });
    fake.rows.titleTag.push({ userId: "u1", titleId: fake.rows.title[0].id, tagId: "new" });
    fake.rows.watch.splice(1, 1);
    fake.rows.watch.push({ ...fake.rows.watch[0], rating: 4 });

    expect(await previewBackup("u1", backup2())).toMatchObject({
      extras: { notes: 1, tags: 2, rewatches: 3 },
      titlesOnShelf: 2,
      notesReplaced: 1,
    });
    expect(await restoreBackup("u1", backup2())).toEqual({
      ...nothing,
      titles: 1,
      tags: 1,
      rewatches: 1,
    });
    expect(fake.rows.userTitle.map((row) => row.note)).toEqual([
      "Watch with subtitles",
      "Written later",
    ]);
    expect(seriesTags()).toEqual(["cosy", "Long", "New"]);
    expect(Object.fromEntries(fake.rows.tag.map((tag) => [tag.name, tag.color]))).toEqual({
      cosy: "blue",
      Long: "green",
      New: null,
    });
    expect(fake.rows.watch).toHaveLength(4);
  });

  it("leaves notes, tags and rewatches alone when the backup is from before they existed", async () => {
    await restoreBackup("u1", backup2());
    const before = contents();

    expect(await restoreBackup("u1", backup())).toEqual(nothing);
    expect(contents()).toEqual(before);
    expect(await previewBackup("u1", backup())).toMatchObject({ extras: null, notesReplaced: 0 });
  });

  it("sets titles back to the backup and keeps what was added later", async () => {
    await restoreBackup("u1", backup());
    fake.rows.userTitle[0].status = "DROPPED";
    fake.rows.userTitle[0].rating = 2;
    fake.rows.userTitle[0].note = "Watch with subtitles";
    const { id } = fake.rows.userTitle[0];
    fake.rows.title[0].posterUrl = "https://image.tmdb.org/newer.jpg";
    fake.rows.userEpisode[0].watchedAt = new Date("2026-12-01T00:00:00.000Z");
    fake.rows.title.push({ id: "new", externalSource: "tmdb", externalId: "99", title: "New" });
    fake.rows.userTitle.push({ id: "n", userId: "u1", titleId: "new", status: "WATCHED" });
    fake.rows.watchHistory.push({
      id: "h",
      userId: "u1",
      titleId: "new",
      episodeId: null,
      action: "STATUS_WATCHED",
      occurredAt: new Date(),
    });

    const summary = await restoreBackup("u1", backup());

    expect(summary).toEqual({ ...nothing, titles: 1, episodes: 1 });
    const entry = fake.rows.userTitle.find((row) => row.titleId === fake.rows.title[0].id);
    // The same entry, because its tags and rewatches would go with it
    expect(entry).toMatchObject({ id, status: "WATCHING", rating: 9.5 });
    expect(entry).toMatchObject({ note: "Watch with subtitles" });
    expect(fake.rows.title[0].posterUrl).toBe("https://image.tmdb.org/newer.jpg");
    expect(fake.rows.userTitle).toHaveLength(3);
    expect(fake.rows.watchHistory).toHaveLength(5);
  });

  it("never touches another user's records", async () => {
    await restoreBackup("u1", backup());
    fake.rows.userTitle.forEach((row) => (row.userId = "u2"));
    fake.rows.userEpisode.forEach((row) => (row.userId = "u2"));
    fake.rows.watchHistory.forEach((row) => (row.userId = "u2"));
    const others = (rows: Row[]) => rows.filter((row) => row.userId === "u2");
    const before = structuredClone(others(fake.rows.userTitle));

    expect(await restoreBackup("u1", backup())).toMatchObject({
      titles: 2,
      episodes: 2,
      history: 4,
    });
    expect(others(fake.rows.userTitle)).toEqual(before);
    expect(others(fake.rows.watchHistory)).toHaveLength(4);
  });

  it("counts records whose title an older backup does not describe", async () => {
    const summary = await restoreBackup("u1", { ...backup(), otherTitles: [] });
    expect(summary).toEqual({ ...nothing, titles: 2, episodes: 2, history: 2, skipped: 2 });
  });

  it("saves nothing when it fails half way", async () => {
    const createMany = vi
      .spyOn(prisma.watchHistory, "createMany")
      .mockRejectedValueOnce(new Error("connection lost"));
    await expect(restoreBackup("u1", backup())).rejects.toThrow("connection lost");
    createMany.mockRestore();
    expect(Object.values(fake.rows).flat()).toEqual([]);
  });

  it("tells what a backup holds and what is on the shelf already", async () => {
    expect(await previewBackup("u1", backup())).toMatchObject({
      titles: 2,
      episodes: 2,
      history: 4,
      titlesOnShelf: 0,
    });
    await restoreBackup("u1", { ...backup(), titles: backup().titles.slice(0, 1) });
    expect(await previewBackup("u1", backup())).toMatchObject({ titlesOnShelf: 1 });
  });
});
