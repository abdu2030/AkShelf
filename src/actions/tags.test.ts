import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { changeTags, readTags } from "@/lib/tags/title-tags";
import { changeTagsAction } from "./tags";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/tags/title-tags", () => ({ changeTags: vi.fn(), readTags: vi.fn() }));

const title = { source: "tmdb", id: "603" } as const;
const add = (name: string) => changeTagsAction({ ...title, change: { type: "add", name } });

describe("changeTagsAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
    vi.mocked(changeTags).mockResolvedValue(true);
    vi.mocked(readTags).mockResolvedValue([]);
  });

  it("does nothing without a session, or while it cannot be checked", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect(await add("Cosy")).toEqual({
      success: false,
      error: "You are signed out. Sign in to save your changes.",
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(auth).mockRejectedValueOnce(new Error("The session could not be checked"));
    expect(await add("Cosy")).toMatchObject({ success: false });
    expect(changeTags).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("changes the tags of the person who is signed in and returns them", async () => {
    const tags = [{ name: "Cosy", color: null, uses: 1, isOnTitle: true }];
    vi.mocked(readTags).mockResolvedValue(tags);
    const input = { ...title, userId: "someone-else", change: { type: "add", name: " Cosy " } };

    expect(await changeTagsAction(input as never)).toEqual({ success: true, tags });
    expect(changeTags).toHaveBeenCalledWith("owner", {
      ...title,
      change: { type: "add", name: "Cosy" },
    });
    expect(readTags).toHaveBeenCalledWith("owner", expect.objectContaining(title));
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("refuses names and colours that cannot be stored", async () => {
    for (const change of [
      { type: "add", name: " \u200b" },
      { type: "add", name: "a".repeat(41) },
      { type: "add", name: { contains: "" } },
      { type: "color", name: "Cosy", color: "url(https://example.com)" },
      { type: "delete", name: "Cosy" },
      undefined,
    ]) {
      expect(await changeTagsAction({ ...title, change } as never)).toMatchObject({
        success: false,
      });
    }
    expect(changeTags).not.toHaveBeenCalled();
    expect((await add("a".repeat(40))).success).toBe(true);
  });

  it("says when the title is gone, and hides the reason of a failure", async () => {
    vi.mocked(changeTags).mockResolvedValueOnce(false);
    expect(await add("Cosy")).toMatchObject({ error: expect.stringContaining("no longer on") });

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(changeTags).mockRejectedValueOnce(new Error("password=secret"));
    expect(JSON.stringify(await add("Cosy"))).not.toContain("secret");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
