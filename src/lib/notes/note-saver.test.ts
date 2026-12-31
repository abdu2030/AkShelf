import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOTE_LIMIT, toNote } from "./note";
import { NoteSaver } from "./note-saver";

const title = { source: "tmdb", id: "603" } as const;
type Body = { note: string | null; from: (string | null)[] };

/** The rules of /api/notes, on a connection that a test can make slow or bad. */
const server = {
  note: null as string | null,
  /** `null`: the title was removed from the shelf. */
  status: 200 as number | null,
  requests: [] as (Body & { keepalive: boolean })[],
  delays: [] as number[],
  lose: [] as ("request" | "answer")[],
  receive({ note, from }: Body) {
    if (this.status !== 200) return Response.json({ error: "No" }, { status: this.status ?? 404 });
    if (![...from, note].includes(this.note)) {
      return Response.json({ note: this.note, at: Date.now() }, { status: 409 });
    }
    this.note = note;
    return Response.json({ at: Date.now() });
  },
};

const storage = new Map<string, string>();
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const open = (note: string | null = null) => {
  server.note = note;
  return new NoteSaver(title, { note, readAt: Date.now() });
};

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  Object.assign(server, { note: null, status: 200, requests: [], delays: [], lose: [] });
  storage.clear();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body: Body = JSON.parse(init.body as string);
    server.requests.push({ ...body, keepalive: init.keepalive === true });
    const [delay = 50, lost] = [server.delays.shift(), server.lose.shift()];
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (lost === "request") throw new TypeError("Failed to fetch");
    const response = server.receive(body);
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (lost === "answer") throw new TypeError("Failed to fetch");
    return response;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("NoteSaver", () => {
  it("saves once after a pause, not after every key", async () => {
    const saver = open();
    for (const text of ["R", "Re", "Red"]) {
      saver.change(text);
      await wait(300);
    }
    expect(saver.getView()).toMatchObject({ text: "Red", state: "saving" });
    expect(server.requests).toHaveLength(0);

    await wait(2000);
    expect(saver.getView().state).toBe("saved");
    expect(server.requests).toEqual([{ ...title, note: "Red", from: [null], keepalive: true }]);
    expect(server.note).toBe("Red");
  });

  it("saves at once when the field is left, and only if there is something to save", async () => {
    const saver = open("Old");
    saver.flush();
    saver.change("New");
    saver.flush();
    await wait(100);
    saver.flush();
    expect(server.requests.map(({ note }) => note)).toEqual(["New"]);
    expect(saver.getView().state).toBe("saved");
  });

  it("goes on typing while a slow save is under way, and saves the rest after it", async () => {
    const saver = open();
    server.delays = [5000];
    saver.change("One");
    await wait(1500);
    saver.change("One two");
    await wait(2000);
    expect(server.requests).toHaveLength(1);
    expect(saver.getView().state).toBe("saving");

    await wait(5000);
    expect(server.note).toBe("One two");
    expect(saver.getView()).toMatchObject({ text: "One two", state: "saved" });
  });

  it("sends the last words when the page closes during a save, in whatever order they arrive", async () => {
    for (const delays of [
      [3000, 100],
      [100, 3000],
    ]) {
      const saver = open("Start");
      server.delays = delays;
      saver.change("Start, middle");
      await wait(1100);
      saver.change("Start, middle, end");
      saver.leave();
      // Browsers report twice that a page goes away
      saver.leave();
      await wait(5000);
      expect(server.requests.splice(0)).toHaveLength(2);
      expect(server.note).toBe("Start, middle, end");
      expect(saver.getView().state).toBe("saved");
      expect(storage.size).toBe(0);
    }
  });

  it("tries again until a save works, and says so meanwhile", async () => {
    const saver = open();
    server.lose = ["request", "request"];
    saver.change("Offline");
    await wait(1200);
    expect(saver.getView().state).toBe("failed");
    expect(saver.isAtRisk).toBe(true);
    await wait(3100);
    expect(saver.getView().state).toBe("failed");
    // The connection is back
    saver.retry();
    await wait(200);
    expect(saver.getView().state).toBe("saved");
    expect(saver.isAtRisk).toBe(false);
    expect(server.note).toBe("Offline");
  });

  it("does not mistake its own text for someone else's when an answer got lost", async () => {
    const saver = open("A");
    server.lose = ["answer"];
    saver.change("AB");
    await wait(1200);
    saver.change("ABC");
    await wait(5000);
    expect(server.note).toBe("ABC");
    expect(saver.getView().state).toBe("saved");
  });

  it("restores a text that was taken back after its answer got lost", async () => {
    const saver = open("A");
    server.lose = ["answer"];
    saver.change("AB");
    await wait(1100);
    expect(server.note).toBe("AB");
    saver.change("A");
    expect(saver.getView().state).not.toBe("saved");
    await wait(5000);
    expect(server.note).toBe("A");
    expect(saver.getView().state).toBe("saved");
  });

  it("asks before it replaces a text from another device", async () => {
    const saver = open("Shared");
    server.note = "From the phone";
    saver.change("From the computer");
    await wait(1200);
    expect(saver.getView()).toEqual({
      text: "From the computer",
      state: "conflict",
      other: "From the phone",
    });
    saver.change("From the computer, longer");
    await wait(60_000);
    expect(server.note).toBe("From the phone");

    saver.keepMine();
    await wait(200);
    expect(server.note).toBe("From the computer, longer");
    expect(saver.getView()).toMatchObject({ state: "saved", other: null });
  });

  it("can take over the other text instead", async () => {
    const saver = open("Shared");
    server.note = null;
    saver.change("Mine");
    await wait(1200);
    expect(saver.getView()).toMatchObject({ state: "conflict", other: null });
    saver.useOther();
    await wait(5000);
    expect(saver.getView()).toMatchObject({ text: "", state: "saved" });
    expect(server.requests).toHaveLength(1);
  });

  it("never cuts a text that is too long, and saves it once it fits", async () => {
    const saver = open();
    const long = "a".repeat(NOTE_LIMIT + 1);
    saver.change(long);
    await wait(5000);
    expect(saver.getView()).toMatchObject({ text: long, state: "too-long" });
    expect(server.requests).toHaveLength(0);
    saver.change(long.slice(1));
    await wait(1200);
    expect(server.note).toHaveLength(NOTE_LIMIT);
  });

  it("stops when the title is not on the shelf, and goes on when it is back", async () => {
    const saver = open("Old");
    server.status = null;
    saver.change("New");
    await wait(60_000);
    expect(server.requests).toHaveLength(1);
    expect(saver.getView().state).toBe("not-on-shelf");

    Object.assign(server, { status: 200, note: null });
    saver.open({ note: null, readAt: Date.now() });
    await wait(200);
    expect(server.note).toBe("New");
  });

  it("waits for the session, and saves after signing in again", async () => {
    const saver = open();
    server.status = 401;
    saver.change("Text");
    await wait(1200);
    expect(saver.getView().state).toBe("signed-out");
    server.status = 200;
    saver.retry();
    await wait(200);
    expect(server.note).toBe("Text");
  });

  it("knows whether a page is older or newer than its last save", async () => {
    const readAt = Date.now();
    const saver = open("Old");
    saver.change("New");
    await wait(2000);
    // The page from the browser's history
    saver.open({ note: "Old", readAt });
    expect(saver.getView().text).toBe("New");
    // A page that was just read, after a change on another device
    saver.open({ note: "Newer", readAt: Date.now() });
    expect(saver.getView()).toMatchObject({ text: "Newer", state: "unchanged" });
    // Never while there is something to save
    saver.change("Mine");
    saver.open({ note: "Newest", readAt: Date.now() + 1 });
    expect(saver.getView().text).toBe("Mine");
  });

  it("hands an unsaved text to the next page of the tab", async () => {
    const saver = open("A");
    server.lose = ["request"];
    saver.change("AB");
    saver.leave();
    const draft = JSON.parse([...storage.values()][0]);

    const next = new NoteSaver(title, { note: "A", readAt: Date.now() });
    next.resume(draft);
    expect(next.getView()).toMatchObject({ text: "AB", state: "saving" });
    await wait(200);
    expect(server.note).toBe("AB");

    // Changed elsewhere since: ask
    const later = new NoteSaver(title, { note: "Other", readAt: Date.now() });
    later.resume(draft);
    expect(later.getView()).toEqual({ text: "AB", state: "conflict", other: "Other" });
  });

  it("deletes a note that is emptied, and treats blanks as empty", async () => {
    const saver = open("A");
    saver.change("  \n");
    await wait(1200);
    expect(server.note).toBeNull();
    expect(saver.getView()).toMatchObject({ text: "  \n", state: "saved" });
    saver.change("");
    await wait(1200);
    expect(server.requests).toHaveLength(1);
  });

  it("does not ask the browser to finish a request that is too large for that", async () => {
    const saver = open("\u1210".repeat(NOTE_LIMIT));
    for (const end of ["a", "b", "c", "d"]) {
      server.lose.push("request");
      saver.change("\u1210".repeat(NOTE_LIMIT - 1) + end);
      saver.leave();
      await wait(100);
    }
    expect(server.requests.map(({ keepalive }) => keepalive)).toEqual([true, true, false, false]);
  });

  it("never says that a text is saved when it is not, whatever the connection does", async () => {
    // A small generator, so that a failure can be repeated
    let seed = 7;
    const random = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;

    for (let round = 0; round < 300; round++) {
      const saver = open(random(2) ? "Start" : null);
      server.delays = Array.from({ length: 20 }, () => random(4000));
      server.lose = Array.from({ length: 8 }, () => (["request", "answer"] as const)[random(6)]);
      for (let step = 0; step < 12; step++) {
        const text = saver.getView().text;
        [
          () => saver.change(text + "abc"[random(3)]),
          () => saver.change(text.slice(0, -1)),
          () => saver.change("Start"),
          () => saver.flush(),
          () => saver.leave(),
          () => saver.retry(),
        ][random(6)]();
        await wait(random(3000));
        const view = saver.getView();
        expect(view.state).not.toBe("conflict");
        if (view.state === "saved") expect(server.note).toBe(toNote(view.text));
      }
      // The connection is good again: the longest wait between two tries is 30 seconds.
      server.lose = [];
      await wait(40_000);
      expect(saver.getView().state).toMatch(/^(saved|unchanged)$/);
      expect(server.note).toBe(toNote(saver.getView().text));
      expect(storage.size).toBe(0);
    }
  });
});
