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
    const FIELDS = ["id", "userId", "titleId", "status", "rating", "startedAt", "watchedAt"];
    FIELDS.push("createdAt", "updatedAt");
    const values = [...(entries.values ?? [])];
    while (values.length > 0) {
      const cells = values.splice(0, FIELDS.length);
      const row: Row = Object.fromEntries(FIELDS.map((field, i) => [field, cells[i]]));
      const old = rows.userTitle.find(
        (other) => other.userId === row.userId && other.titleId === row.titleId,
      );
      if (old) Object.assign(old, row, { id: old.id });
      else rows.userTitle.push(row);
    }
  };
  const client: Record<string, unknown> = { $executeRaw: saveEntries };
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
const base = { genres: [], seasons: [] };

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
  otherTitles: [{ ...base, ...removed, title: "Removed", type: "TV" }],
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

describe("restoreBackup", () => {
  beforeEach(() => fake.reset());

  it("fills an empty database with everything the backup holds", async () => {
    const summary = await restoreBackup("u1", backup());

    expect(summary).toEqual({ titles: 2, episodes: 2, history: 4, skipped: 0 });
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

    expect(await restoreBackup("u1", backup())).toEqual({
      titles: 0,
      episodes: 0,
      history: 0,
      skipped: 0,
    });
    expect(contents()).toEqual(before);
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

    expect(summary).toEqual({ titles: 1, episodes: 1, history: 0, skipped: 0 });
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
    expect(summary).toEqual({ titles: 2, episodes: 2, history: 2, skipped: 2 });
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
