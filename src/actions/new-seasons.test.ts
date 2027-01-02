import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { skipSeasonAction } from "./new-seasons";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { $executeRaw: vi.fn() } }));

const saved = () => vi.mocked(prisma.$executeRaw).mock.calls.map(([, ...values]) => values);

describe("skipSeasonAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  });

  it("remembers the season of the owner's series, and takes it back", async () => {
    expect(await skipSeasonAction({ titleId: "t1", season: 2 })).toEqual({ success: true });
    expect(await skipSeasonAction({ titleId: "t1", season: null })).toEqual({ success: true });
    expect(saved()).toEqual([
      [2, "owner", "t1"],
      [null, "owner", "t1"],
    ]);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("changes nothing without a session, or with something else than a season", async () => {
    for (const season of [0, 1.5, -1, 1e9, "2", undefined]) {
      const answer = await skipSeasonAction({ titleId: "t1", season } as never);
      expect(answer.success).toBe(false);
    }
    vi.mocked(auth).mockResolvedValue(null as never);
    const answer = await skipSeasonAction({ titleId: "t1", season: 2 });
    expect(answer).toEqual({ success: false, error: expect.stringContaining("signed out") });
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it("says so if the database is away", async () => {
    vi.mocked(prisma.$executeRaw).mockRejectedValue(new Error("down"));
    const answer = await skipSeasonAction({ titleId: "t1", season: 2 });
    expect(answer).toEqual({ success: false, error: expect.stringContaining("cannot be reached") });
    expect(refresh).not.toHaveBeenCalled();
  });
});
