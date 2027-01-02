import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { refreshDueReleases } from "./refresh";
import { refreshReleases } from "./storage";

vi.mock("@/lib/db", () => ({ prisma: { title: { findMany: vi.fn() } } }));
vi.mock("./storage", () => ({ refreshReleases: vi.fn() }));

const due = (...ids: string[]) =>
  vi
    .mocked(prisma.title.findMany)
    .mockResolvedValue(
      ids.map((id) => ({ id, externalSource: "tmdb", externalId: `x-${id}`, type: "TV" })) as never,
    );

describe("refreshDueReleases", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("refreshes a few titles, and says where to go on", async () => {
    due("b", "c", "d", "e", "f");
    expect(await refreshDueReleases("a")).toEqual({ failed: 0, next: "f" });
    expect(refreshReleases).toHaveBeenCalledTimes(5);
    expect(prisma.title.findMany).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { gt: "a" } }),
        orderBy: { id: "asc" },
        take: 5,
      }),
    );
  });

  it("is finished when fewer are left", async () => {
    due("g");
    expect(await refreshDueReleases("f")).toEqual({ failed: 0, next: null });
    due();
    expect(await refreshDueReleases("g")).toEqual({ failed: 0, next: null });
  });

  it("does not stop at a title that fails, and logs which one it was", async () => {
    due("b", "c", "d", "e", "f");
    vi.mocked(refreshReleases).mockImplementation(async ({ id }) => {
      if (id === "b" || id === "f") throw new Error("not found");
    });
    expect(await refreshDueReleases("")).toEqual({ failed: 2, next: "f" });
    expect(refreshReleases).toHaveBeenCalledTimes(5);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("tmdb x-b"),
      expect.anything(),
    );
  });
});
