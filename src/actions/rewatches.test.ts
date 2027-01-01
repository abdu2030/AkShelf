import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { logRewatch, removeRewatch } from "@/lib/watches/rewatches";
import { logRewatchAction, removeRewatchAction } from "./rewatches";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/watches/rewatches", () => ({ logRewatch: vi.fn(), removeRewatch: vi.fn() }));

const title = {
  source: "tmdb",
  id: "603",
  rewatchId: "0b0f4a5e-6c1f-4d5e-9a53-0d5f1a0c7e11",
} as const;
const rewatch = { ...title, day: "2026-12-12", rating: 9 };

describe("rewatch actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
    vi.mocked(logRewatch).mockResolvedValue("logged");
  });

  it("do nothing without a session, or while it cannot be checked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const act of [() => logRewatchAction(rewatch), () => removeRewatchAction(title)]) {
      vi.mocked(auth).mockResolvedValueOnce(null as never);
      expect(await act()).toEqual({
        success: false,
        error: "You are signed out. Sign in to save your changes.",
      });
      vi.mocked(auth).mockRejectedValueOnce(new Error("The session could not be checked"));
      expect(await act()).toMatchObject({ success: false });
    }
    expect(logRewatch).not.toHaveBeenCalled();
    expect(removeRewatch).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("save for the person who is signed in, whoever the request names", async () => {
    const input = { ...rewatch, rating: 8.456, userId: "someone-else" };
    expect(await logRewatchAction(input)).toEqual({ success: true });
    expect(logRewatch).toHaveBeenCalledWith("owner", { ...rewatch, rating: 8.46 });

    expect(await logRewatchAction({ ...rewatch, day: null, rating: null })).toEqual({
      success: true,
    });
    expect(await removeRewatchAction(title)).toEqual({ success: true });
    expect(removeRewatch).toHaveBeenCalledWith("owner", title);
    expect(revalidatePath).toHaveBeenCalledWith("/title/[id]", "page");
  });

  it("refuse dates and ratings that cannot be right", async () => {
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    for (const change of [
      { day: nextWeek },
      { day: "0002-06-15" },
      { day: "2026-02-30" },
      { day: "2026-12-12T10:00:00Z" },
      { day: "" },
      { day: undefined },
      { rating: 0 },
      { rating: 10.1 },
      { rating: NaN },
      { rating: "9" },
      { rewatchId: "first" },
      { source: "imdb" },
    ]) {
      expect(await logRewatchAction({ ...rewatch, ...change } as never)).toEqual({
        success: false,
        error: "Check the date and the rating.",
      });
    }
    expect(await removeRewatchAction({ ...title, rewatchId: { not: "" } } as never)).toMatchObject({
      success: false,
    });
    expect(logRewatch).not.toHaveBeenCalled();
    expect(removeRewatch).not.toHaveBeenCalled();
  });

  it("say why a rewatch was not logged, and do not refresh anything", async () => {
    for (const [result, text] of [
      ["not-on-shelf", "no longer on your shelf"],
      ["not-watched", "as watched first"],
      ["before-first-watch", "before your first watch"],
    ] as const) {
      vi.mocked(logRewatch).mockResolvedValueOnce(result);
      expect(await logRewatchAction(rewatch)).toEqual({
        success: false,
        error: expect.stringContaining(text),
      });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
