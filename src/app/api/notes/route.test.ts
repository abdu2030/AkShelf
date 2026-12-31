import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { NOTE_LIMIT } from "@/lib/notes/note";
import { saveNote } from "@/lib/notes/save-note";
import { PUT } from "./route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/notes/save-note", () => ({ saveNote: vi.fn() }));

const input = { source: "tmdb", id: "603", note: "Red pill", from: [null] };
const send = (body: unknown, type = "application/json") =>
  PUT(
    new Request("http://localhost/api/notes", {
      method: "PUT",
      headers: { "Content-Type": type },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("PUT /api/notes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(saveNote).mockResolvedValue({ status: "saved" });
  });

  it("saves the note of the person who is signed in", async () => {
    const before = Date.now();
    const response = await send({ ...input, userId: "someone-else" });

    expect(response.status).toBe(200);
    expect((await response.json()).at).toBeGreaterThanOrEqual(before);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(saveNote).toHaveBeenCalledWith("u1", input);
  });

  it("saves nothing without a session, or while it cannot be checked", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await send(input)).status).toBe(401);
    vi.mocked(auth).mockRejectedValueOnce(new Error("The session could not be checked"));
    expect((await send(input)).status).toBe(503);
    expect(saveNote).not.toHaveBeenCalled();
  });

  it("refuses types that another site could send without permission", async () => {
    for (const type of ["text/plain", "multipart/form-data", "application/x-www-form-urlencoded"]) {
      expect((await send(input, type)).status).toBe(415);
    }
    expect(saveNote).not.toHaveBeenCalled();
  });

  it("accepts a note up to the limit and refuses anything else", async () => {
    // Three bytes each, and the longest list of earlier notes that the editor sends
    const longest = "\u1210".repeat(NOTE_LIMIT);
    expect((await send({ ...input, note: longest, from: Array(6).fill(longest) })).status).toBe(
      200,
    );

    vi.mocked(saveNote).mockClear();
    for (const body of [
      { ...input, note: "a".repeat(NOTE_LIMIT + 1) },
      { ...input, note: 5 },
      { ...input, source: "imdb" },
      { ...input, from: [] },
      { source: "tmdb", id: "603", note: "x" },
      "not json",
      "null",
    ]) {
      expect((await send(body)).status).toBe(400);
    }
    expect((await send("x".repeat(300 * 1024))).status).toBe(413);
    expect(saveNote).not.toHaveBeenCalled();
  });

  it("stores a blank note as none, and characters that the database refuses not at all", async () => {
    await send({ ...input, note: " \n ", from: ["", "a"] });
    expect(saveNote).toHaveBeenLastCalledWith("u1", { ...input, note: null, from: [null, "a"] });
    await send({ ...input, note: "a\u0000b \ud83c" });
    expect(saveNote).toHaveBeenLastCalledWith("u1", { ...input, note: "ab \ufffd" });
  });

  it("returns the other text when the note was changed elsewhere", async () => {
    vi.mocked(saveNote).mockResolvedValue({ status: "changed", note: "Blue pill" });
    const response = await send(input);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ note: "Blue pill", at: expect.any(Number) });
  });

  it("says when the title is not on the shelf, and when the database fails", async () => {
    vi.mocked(saveNote).mockResolvedValueOnce({ status: "not-on-shelf" });
    expect((await send(input)).status).toBe(404);

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(saveNote).mockRejectedValueOnce(new Error("password=secret"));
    const response = await send(input);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret");
  });
});
