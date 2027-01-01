import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma, WatchStatus } from "@prisma/client";
import type { EntryState } from "@/lib/validation/tracking";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { metadataService } from "@/lib/metadata/service";
import { revalidatePath } from "next/cache";
import {
  batchSeasonProgressAction,
  batchSeriesProgressAction,
  toggleEpisodeProgressAction,
  undoProgressAction,
} from "./tracking";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { $transaction: vi.fn() } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/metadata/service", () => ({
  metadataService: { getTitleSeasons: vi.fn() },
}));

const oldDate = new Date("2026-10-19T17:38:44.657Z");
const input = {
  titleExternalSource: "anilist" as const,
  titleExternalId: "9919",
  titleName: "Blue Exorcist",
  mediaType: "ANIME" as const,
  seasonNumber: 1,
  watched: true,
};

// This fake stores writes so completion checks read the post-mutation progress.
// It also enforces the user/title scope of every progress read.
function setup(counts = [25], initialStatus: WatchStatus = "WATCHING") {
  const progress = new Map<string, Date>();
  const added = new Set<string>();
  let entry: EntryState | null = {
    status: initialStatus,
    startedAt: null,
    watchedAt: initialStatus === "WATCHED" ? oldDate : null,
  };
  const isEntry = (where: Partial<EntryState>) =>
    entry !== null &&
    (["status", "startedAt", "watchedAt"] as const).every(
      (key) => String(where[key]) === String(entry?.[key]),
    );
  const seasons = counts.map((episodeCount, index) => ({
    seasonNumber: index + 1,
    name: `Season ${index + 1}`,
    episodeCount,
  }));
  vi.mocked(metadataService.getTitleSeasons).mockResolvedValue(seasons);
  const tx = {
    title: {
      upsert: vi.fn().mockResolvedValue({ id: "title" }),
      findUnique: vi.fn().mockResolvedValue({ id: "title" }),
    },
    season: {
      upsert: vi.fn().mockImplementation(({ where }) => {
        const number = where.titleId_seasonNumber.seasonNumber;
        return { id: String(number), ...seasons[number - 1] };
      }),
    },
    episode: {
      upsert: vi.fn().mockImplementation(({ where }) => {
        const { seasonId, episodeNumber } = where.seasonId_episodeNumber;
        return { id: `${seasonId}:${episodeNumber}` };
      }),
      findMany: vi.fn().mockImplementation(({ where }) => {
        if (where.seasonId) {
          return where.episodeNumber.in.map((n: number) => ({ id: `${where.seasonId}:${n}` }));
        }
        expect(where.season).toEqual({ titleId: "title" });
        const ids: string[] = where.id?.in ?? [...new Set([...added, ...progress.keys()])];
        return ids.filter((id) => id.startsWith("1:")).map((id) => ({ id }));
      }),
      createMany: vi.fn().mockImplementation(({ data }) => {
        for (const row of data) added.add(`${row.seasonId}:${row.episodeNumber}`);
      }),
    },
    userEpisode: {
      upsert: vi.fn().mockImplementation(({ where, create, update }) => {
        const key = where.userId_episodeId.episodeId;
        progress.set(
          key,
          progress.has(key) ? (update.watchedAt ?? progress.get(key)) : create.watchedAt,
        );
      }),
      createMany: vi.fn().mockImplementation(({ data }) => {
        let count = 0;
        for (const row of data) {
          if (progress.has(row.episodeId)) continue;
          progress.set(row.episodeId, row.watchedAt);
          count++;
        }
        return { count };
      }),
      deleteMany: vi.fn().mockImplementation(({ where }) => {
        expect(where.userId).toBe("owner");
        const keys: string[] =
          where.episodeId?.in ??
          [...progress.keys()].filter((key) => +progress.get(key)! === +where.watchedAt);
        return { count: keys.filter((key) => progress.delete(key)).length };
      }),
      findMany: vi.fn().mockImplementation(({ where }) => {
        if (where.episodeId) {
          expect(where.userId).toBe("owner");
          return where.episodeId.in
            .filter((id: string) => progress.has(id))
            .map((episodeId: string) => ({ episodeId, watchedAt: progress.get(episodeId) }));
        }
        expect(where).toEqual({ userId: "owner", episode: { season: { titleId: "title" } } });
        return [...progress.keys()].map((key) => {
          const [seasonNumber, episodeNumber] = key.split(":").map(Number);
          return { episode: { episodeNumber, season: { seasonNumber } } };
        });
      }),
    },
    userTitle: {
      findUnique: vi.fn().mockImplementation(() => entry && { ...entry }),
      upsert: vi.fn().mockImplementation(({ create, update }) => {
        const { status, startedAt, watchedAt } = entry ? { ...entry, ...update } : create;
        entry = { status, startedAt, watchedAt };
      }),
      updateMany: vi.fn().mockImplementation(({ where, data }) => {
        if (!isEntry(where)) return { count: 0 };
        entry = { ...entry, ...data };
        return { count: 1 };
      }),
      deleteMany: vi.fn().mockImplementation(({ where }) => {
        if (!isEntry(where)) return { count: 0 };
        entry = null;
        return { count: 1 };
      }),
    },
    watchHistory: { create: vi.fn() },
  };
  vi.mocked(prisma.$transaction).mockImplementation(async (callback) =>
    callback(tx as unknown as Prisma.TransactionClient),
  );
  return {
    tx,
    progress,
    countQueries: () =>
      Object.values(tx)
        .flatMap((table): { mock: { calls: unknown[] } }[] => Object.values(table))
        .reduce((sum, query) => sum + query.mock.calls.length, 0),
    state: () => ({ status: entry?.status, watchedAt: entry?.watchedAt }),
    /** Everything that an undo has to bring back. */
    saved: () => ({ entry: entry && { ...entry }, ticked: new Map([...progress].sort()) }),
    setEntry: (value: EntryState | null) => (entry = value),
  };
}

describe("episode and season completion persistence", () => {
  it("keeps a combined ongoing anime Watching when only a partial streaming list is known", async () => {
    setup([2]);
    vi.mocked(metadataService.getTitleSeasons).mockResolvedValue([
      { seasonNumber: 1, name: "Season 1", episodeCount: 2, episodeCountKnown: false },
    ]);
    const result = await batchSeasonProgressAction({
      ...input,
      episodeNumbers: [1, 2],
    });
    expect(result).toMatchObject({ success: true, status: "WATCHING" });
  });
  beforeEach(() => {
    vi.resetAllMocks();
    (auth as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue({
      user: { id: "owner" },
    });
  });

  it.each([
    ["9919", 25],
    ["158931", 12],
    ["21861", 12],
  ] as const)("marks Blue Exorcist entry %s WATCHED after its entire season", async (id, count) => {
    const db = setup([count]);
    const result = await batchSeasonProgressAction({
      ...input,
      titleExternalId: id,
      episodeNumbers: Array.from({ length: count }, (_, i) => i + 1),
    });
    expect(result).toMatchObject({ success: true, status: "WATCHED" });
    expect(db.state()).toEqual({ status: "WATCHED", watchedAt: expect.any(Date) });
    expect(db.progress.size).toBe(count);
  });

  it("completes on the final individual episode and revalidates database title URLs", async () => {
    const db = setup([3]);
    db.progress.set("1:1", oldDate);
    db.progress.set("1:2", oldDate);
    const result = await toggleEpisodeProgressAction({ ...input, episodeNumber: 3 });
    expect(result).toMatchObject({
      success: true,
      status: "WATCHED",
      previousStatus: "WATCHING",
      statusTransitioned: true,
    });
    expect(db.state().status).toBe("WATCHED");
    expect(revalidatePath).toHaveBeenCalledWith("/title/db-title");
    expect(revalidatePath).toHaveBeenCalledWith("/watchlist");
  });

  it("keeps a TV show WATCHING when another season has not been loaded or watched", async () => {
    const db = setup([3, 2]);
    const result = await batchSeasonProgressAction({
      ...input,
      titleExternalSource: "tmdb",
      mediaType: "TV",
      episodeNumbers: [1, 2, 3],
    });
    expect(result).toMatchObject({ success: true, status: "WATCHING" });
    expect(db.state().watchedAt).toBeNull();
    const finished = await batchSeasonProgressAction({
      ...input,
      titleExternalSource: "tmdb",
      mediaType: "TV",
      seasonNumber: 2,
      episodeNumbers: [1, 2],
    });
    expect(finished.status).toBe("WATCHED");
  });

  it("does not shrink a season or complete it when marking only its first episodes", async () => {
    const db = setup([25]);
    const result = await batchSeasonProgressAction({ ...input, episodeNumbers: [1, 2, 3] });
    expect(result).toMatchObject({ success: true, status: "WATCHING" });
    expect(db.tx.season.upsert.mock.calls[0][0]).toMatchObject({
      update: {},
      create: { episodeCount: 25 },
    });
  });

  it("does not substitute extra episodes for missing required episodes", async () => {
    const db = setup([3]);
    db.progress.set("0:1", oldDate);
    db.progress.set("1:1", oldDate);
    db.progress.set("1:99", oldDate);
    expect((await toggleEpisodeProgressAction({ ...input, episodeNumber: 2 })).status).toBe(
      "WATCHING",
    );
  });

  it.each(["episode", "season"])(
    "preserves completion and original dates when re-marking a %s",
    async (kind) => {
      const db = setup([3], "WATCHED");
      db.progress.set("1:1", oldDate);
      const result =
        kind === "episode"
          ? await toggleEpisodeProgressAction({ ...input, episodeNumber: 1 })
          : await batchSeasonProgressAction({ ...input, episodeNumbers: [1, 2, 3] });
      expect(result.status).toBe("WATCHED");
      expect(db.state().watchedAt).toEqual(oldDate);
      expect(db.progress.get("1:1")).toEqual(oldDate);
    },
  );

  it("reopens a completed title when unwatching an episode, then returns to planned when empty", async () => {
    const db = setup([2], "WATCHED");
    db.progress.set("1:1", oldDate);
    db.progress.set("1:2", oldDate);
    expect(
      (await toggleEpisodeProgressAction({ ...input, episodeNumber: 2, watched: false })).status,
    ).toBe("WATCHING");
    expect(
      (await batchSeasonProgressAction({ ...input, episodeNumbers: [1], watched: false })).status,
    ).toBe("PLAN_TO_WATCH");
  });

  it("keeps the first watch date while a series is ticked off again", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T20:00:00Z") });
    try {
      const db = setup([2], "WATCHED");
      db.progress.set("1:1", oldDate);
      db.progress.set("1:2", oldDate);
      const toggle = (episodeNumber: number, watched: boolean) =>
        toggleEpisodeProgressAction({ ...input, episodeNumber, watched });

      await batchSeasonProgressAction({ ...input, episodeNumbers: [1, 2], watched: false });
      expect(db.state()).toEqual({ status: "PLAN_TO_WATCH", watchedAt: oldDate });
      await toggle(1, true);
      expect(db.state()).toEqual({ status: "WATCHING", watchedAt: oldDate });
      await toggle(2, true);
      expect(db.state()).toEqual({ status: "WATCHED", watchedAt: oldDate });

      await batchSeriesProgressAction({ ...input, watched: false });
      expect(db.state()).toEqual({ status: "PLAN_TO_WATCH", watchedAt: oldDate });
      await batchSeriesProgressAction({ ...input, watched: true });
      expect(db.state()).toEqual({ status: "WATCHED", watchedAt: oldDate });
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the dates of ticked episodes when the whole series is marked as watched", async () => {
    const db = setup([2]);
    db.progress.set("1:1", oldDate);
    await batchSeriesProgressAction({
      ...input,
      watched: true,
      seasons: [{ seasonNumber: 1, episodeCount: 2 }],
    });
    expect(db.progress.get("1:1")).toEqual(oldDate);
    expect(db.progress.get("1:2")).toEqual(expect.any(Date));
    expect(db.state()).toEqual({ status: "WATCHED", watchedAt: expect.any(Date) });
  });

  it.each(["season", "series"])(
    "needs no more queries for a %s of 1,100 episodes than for a short one",
    async (kind) => {
      const countQueries = async (episodeCount: number) => {
        const db = setup([episodeCount]);
        const result =
          kind === "series"
            ? await batchSeriesProgressAction({
                ...input,
                seasons: [{ seasonNumber: 1, episodeCount }],
              })
            : await batchSeasonProgressAction({
                ...input,
                episodeNumbers: Array.from({ length: episodeCount }, (_, i) => i + 1),
              });
        expect(result).toMatchObject({ success: true, status: "WATCHED", count: episodeCount });
        expect(db.progress.size).toBe(episodeCount);
        return db.countQueries();
      };
      expect(await countQueries(1100)).toBe(await countQueries(2));
    },
  );

  describe("undo", () => {
    const series = { ...input, seasons: [{ seasonNumber: 1, episodeCount: 3 }] };
    const season = { ...input, episodeNumbers: [1, 2, 3] };
    const changes = {
      "the whole season": (watched: boolean) => batchSeasonProgressAction({ ...season, watched }),
      "the whole series": (watched: boolean) => batchSeriesProgressAction({ ...series, watched }),
      "one episode": (watched: boolean) =>
        toggleEpisodeProgressAction({ ...input, episodeNumber: 2, watched }),
    };
    const undo = (change: unknown) =>
      undoProgressAction({ ...input, change: structuredClone(change) } as never);

    const startedAt = new Date("2026-09-01T10:00:00.000Z");
    const anEntry = (status: WatchStatus): EntryState => ({
      status,
      startedAt,
      watchedAt: status === "WATCHED" ? oldDate : null,
    });
    const day = (n: number) => new Date(+oldDate - n * 24 * 60 * 60 * 1000);

    describe.each(Object.entries(changes))("of %s", (_name, act) => {
      it.each([
        ["marked as watched", true, anEntry("ON_HOLD"), { "1:1": day(3), "1:3": day(1) }],
        ["marked as watched again", true, anEntry("WATCHED"), { "1:1": day(3) }],
        ["added to the shelf", true, null, {}],
        ["unticked", false, anEntry("WATCHED"), { "1:1": day(3), "1:2": day(2), "1:3": day(1) }],
        ["unticked in part", false, anEntry("DROPPED"), { "1:2": day(2) }],
      ] as const)("brings back a title that was %s", async (_case, watched, entry, ticked) => {
        const db = setup([3]);
        db.setEntry(entry);
        for (const [id, date] of Object.entries(ticked)) db.progress.set(id, date);
        const before = db.saved();

        const { change } = await act(watched);
        expect(db.saved()).not.toEqual(before);
        expect(await undo(change)).toEqual({ success: true });
        expect(db.saved()).toEqual(before);

        // Sent again, because the answer got lost
        db.tx.watchHistory.create.mockClear();
        expect(await undo(change)).toEqual({ success: true });
        expect(db.saved()).toEqual(before);
      });

      it("leaves what was changed since then on another device", async () => {
        const db = setup([3]);
        db.setEntry(anEntry("ON_HOLD"));
        const { change } = await act(true);
        db.progress.set("1:99", day(0));
        db.setEntry(anEntry("DROPPED"));

        await undo(change);
        expect(db.saved()).toEqual({
          entry: anEntry("DROPPED"),
          ticked: new Map([["1:99", day(0)]]),
        });
      });
    });

    it("keeps a title on the shelf that has been given a note, a tag or a rating", async () => {
      const db = setup([3]);
      db.setEntry(null);
      const { change } = await changes["the whole season"](true);
      db.tx.userTitle.deleteMany.mockReturnValueOnce({ count: 0 });
      await undo(change);
      expect(db.saved()).toEqual({
        entry: { status: "PLAN_TO_WATCH", startedAt: null, watchedAt: null },
        ticked: new Map(),
      });
      expect(db.tx.userTitle.deleteMany.mock.lastCall?.[0].where).toMatchObject({
        userId: "owner",
        rating: null,
        note: null,
        tags: { none: {} },
        watches: { none: { isRewatch: true } },
      });
    });

    it("does not tick episodes of another title", async () => {
      const db = setup([3]);
      const { change } = await changes["one episode"](true);
      const unticked = [{ episodeId: "another-title:1", watchedAt: oldDate }];
      await undo({ ...change, unticked });
      expect(db.progress.size).toBe(0);
    });

    it("refuses what no change can have returned, and says when it could not be saved", async () => {
      const db = setup([3]);
      const { change } = await changes["one episode"](true);
      const saved = db.saved();
      for (const wrong of [
        undefined,
        {},
        { ...change, changedAt: "2026-01-01" },
        { ...change, changedAt: new Date(NaN) },
        { ...change, after: { ...change!.after, status: "FINISHED" } },
        { ...change, after: { ...change!.after, watchedAt: undefined } },
        { ...change, unticked: [{ episodeId: { not: "" }, watchedAt: oldDate }] },
      ]) {
        expect(await undo(wrong)).toEqual({
          success: false,
          error: "This change cannot be undone. Reload the page.",
        });
      }

      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(revalidatePath).mockClear();
      vi.mocked(prisma.$transaction).mockRejectedValue(new Error("Disk full"));
      expect(await undo(change)).toMatchObject({ success: false });
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(db.saved()).toEqual(saved);
    });
  });

  it.each([{ seasons: [] }, { seasons: [{ seasonNumber: 1, name: "Unknown", episodeCount: 0 }] }])(
    "does not auto-complete without known season totals",
    async ({ seasons }) => {
      setup([1]);
      vi.mocked(metadataService.getTitleSeasons).mockResolvedValue(seasons);
      expect((await toggleEpisodeProgressAction({ ...input, episodeNumber: 1 })).status).toBe(
        "WATCHING",
      );
    },
  );

  it("records progress conservatively when the metadata provider is unavailable", async () => {
    const db = setup([1]);
    vi.mocked(metadataService.getTitleSeasons).mockRejectedValue(new Error("Provider unavailable"));
    expect(await toggleEpisodeProgressAction({ ...input, episodeNumber: 1 })).toMatchObject({
      success: true,
      status: "WATCHING",
    });
    expect(db.progress.has("1:1")).toBe(true);
  });
});
