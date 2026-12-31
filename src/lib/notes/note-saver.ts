import { NOTE_LIMIT, toNote, type NoteTitle } from "./note";

const PAUSE_MS = 1000;
const RETRY_MS = [3000, 10_000, 30_000];
/** Longer than a free server needs to answer when it is awake. A sleeping one gets another try. */
const TIMEOUT_MS = 30_000;
/** Browsers finish at most 64 KB of requests for a page that is closed. */
const KEEPALIVE_BYTES = 60_000;

export type NoteState =
  | "unchanged"
  | "saving"
  | "saved"
  // Not saved, and tried again until it works
  | "failed"
  | "signed-out"
  // Not saved until something is done about it
  | "too-long"
  | "conflict"
  | "not-on-shelf";

export interface NoteView {
  text: string;
  state: NoteState;
  /** In a conflict: what the note says on the server. */
  other: string | null;
}

/** What a page shows: the note, and when the server read it. */
export interface NotePage {
  note: string | null;
  readAt: number;
}

/**
 * Saves a note while it is written, one second after the last key.
 *
 * It is not part of the page, so a note that could not be saved yet is not lost when another page
 * is opened. It also knows better than a page from the browser's history, which shows the note as it
 * was back then.
 */
export class NoteSaver {
  private view: NoteView;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What the server holds, as far as this tab knows, and since when. */
  private stored: string | null;
  private storedAt: number;
  /** Texts that were sent without an answer yet. The server may hold any of them. */
  private unconfirmed: (string | null)[] = [];
  private failures = 0;
  /** Counts requests. Only the answer to the last one matters. */
  private turn = 0;
  private underWay = 0;
  /** The texts that requests under way may still replace. */
  private replaceable: (string | null)[] = [];

  constructor(
    private readonly title: NoteTitle,
    page: NotePage,
  ) {
    this.stored = page.note;
    this.storedAt = page.readAt;
    this.view = { text: page.note ?? "", state: "unchanged", other: null };
  }

  getView = () => this.view;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private show(change: Partial<NoteView>) {
    this.view = { ...this.view, ...change };
    this.listeners.forEach((listener) => listener());
  }

  /** Also while the server may hold a text that was sent before and has been taken back since. */
  private get isUnsaved() {
    return toNote(this.view.text) !== this.stored || this.unconfirmed.length > 0;
  }

  /** Whether the text cannot be saved before something is done about it. */
  private get isBlocked() {
    return this.view.state === "conflict" || this.view.state === "not-on-shelf";
  }

  /** Whether closing the tab would lose text. A save that is under way is finished anyway. */
  get isAtRisk() {
    return (
      this.isUnsaved && ["failed", "signed-out", "too-long", "conflict"].includes(this.view.state)
    );
  }

  /** Called with what a page shows, which may be older or newer than what this tab knows. */
  open({ note, readAt }: NotePage) {
    if (this.view.state === "not-on-shelf") {
      // It is on the shelf again, or the page is an old one and the next answer says so.
      this.stored = note;
      this.show({ state: "saving" });
      this.plan(0);
    } else if (!this.isUnsaved && readAt > this.storedAt) {
      this.storedAt = readAt;
      if (note === this.stored) return;
      this.stored = note;
      this.show({ text: note ?? "", state: "unchanged" });
    }
  }

  change(text: string) {
    this.show({ text });
    if (!this.isBlocked) this.plan(PAUSE_MS);
  }

  /** Saves without waiting for a pause, for example when the field loses the focus. */
  flush = () => {
    if (this.timer !== undefined) this.plan(0);
  };

  /** Tries again without waiting, because the connection or the session may be back. */
  retry() {
    if (["failed", "signed-out"].includes(this.view.state)) this.plan(0);
  }

  keepMine = () => {
    this.stored = this.view.other;
    this.show({ state: "saving", other: null });
    this.plan(0);
  };

  useOther = () => {
    this.stored = this.view.other;
    this.show({ text: this.view.other ?? "", state: "saved", other: null });
    this.plan(0);
  };

  /** The page is about to disappear, perhaps for good. */
  leave() {
    if (!this.isUnsaved) return;
    const note = toNote(this.view.text);
    // There is no time to wait for a request that is under way, and it may arrive after this one.
    // Then it is refused, unless this text is one that it may replace.
    const isSafe =
      this.underWay === 0 || (note !== this.unconfirmed.at(-1) && !this.replaceable.includes(note));
    if (isSafe && !this.isBlocked && this.view.state !== "too-long") void this.send();
    // The next page may be read before the note arrives, and it may not arrive at all.
    const draft: Draft = { text: this.view.text, from: [this.stored, ...this.unconfirmed] };
    writeDraft(this.title, draft);
  }

  /** Goes on with a text that the last page of this tab could not save. */
  resume({ text, from }: Draft) {
    if (toNote(text) === this.stored) return writeDraft(this.title, null);
    if (from.includes(this.stored)) {
      this.unconfirmed = from.filter((note) => note !== this.stored);
      this.show({ text, state: "saving" });
      this.plan(0);
    } else {
      this.show({ text, state: "conflict", other: this.stored });
    }
  }

  /** Decides what happens to the text as it is now. */
  private plan(delay: number) {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.view.text.length > NOTE_LIMIT) return this.show({ state: "too-long" });
    if (!this.isUnsaved) {
      this.failures = 0;
      writeDraft(this.title, null);
      if (this.view.state !== "unchanged") this.show({ state: "saved" });
      return;
    }
    // A problem stays visible until a save has worked.
    if (this.failures === 0) this.show({ state: "saving" });
    this.timer = setTimeout(() => {
      this.timer = undefined;
      // Otherwise the answer to that request continues. An older one must not arrive last.
      if (this.underWay === 0) void this.send();
    }, delay);
  }

  private async send() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const note = toNote(this.view.text);
    const from = [this.stored, ...this.unconfirmed];
    this.unconfirmed = [...this.unconfirmed.filter((text) => text !== note), note].slice(-5);
    this.replaceable = this.underWay === 0 ? from : [...this.replaceable, ...from];
    this.underWay += 1;
    const turn = ++this.turn;
    const { status, at, other } = await request({ ...this.title, note, from });
    this.underWay -= 1;
    if (turn !== this.turn) {
      if (this.underWay === 0 && this.timer === undefined && !this.isBlocked) this.plan(0);
      return;
    }

    if (status === 200 || status === 409) {
      this.failures = 0;
      this.unconfirmed = [];
      this.storedAt = at;
    }
    if (status === 200) {
      this.stored = note;
      // Unless the next save is planned already
      if (this.timer === undefined) this.plan(0);
    } else if (status === 409) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.show({ state: "conflict", other });
    } else if (status === 404) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.unconfirmed = [];
      this.show({ state: "not-on-shelf" });
    } else {
      const wait = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)];
      this.failures += 1;
      this.show({ state: status === 401 ? "signed-out" : "failed" });
      this.plan(wait);
    }
  }
}

async function request(input: NoteTitle & { note: string | null; from: (string | null)[] }) {
  try {
    const body = JSON.stringify(input);
    const response = await fetch("/api/notes", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: new Blob([body]).size < KEEPALIVE_BYTES,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { at = 0, note: other = null } = await response.json();
    return { status: response.status, at, other };
  } catch {
    // No connection, or an answer that is not from this app
    return { status: 0, at: 0, other: null };
  }
}

interface Draft {
  text: string;
  from: (string | null)[];
}

const keyOf = ({ source, id }: NoteTitle) => `akshelf:note:${source}:${id}`;

/** Keeps a text for the next page of this tab. The browser forgets it when the tab is closed. */
function writeDraft(title: NoteTitle, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(keyOf(title), JSON.stringify(draft));
    else sessionStorage.removeItem(keyOf(title));
  } catch {
    // Storage is full or switched off. The request may still arrive.
  }
}

function readDraft(title: NoteTitle): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(keyOf(title)) ?? "null");
    return typeof draft?.text === "string" && Array.isArray(draft.from) ? draft : null;
  } catch {
    return null;
  }
}

/** The savers of this tab. Stays empty on the server, which has many visitors. */
const savers = new Map<string, NoteSaver>();

function watchPage() {
  const leaveAll = () => savers.forEach((saver) => saver.leave());
  const retryAll = () => savers.forEach((saver) => saver.retry());

  window.addEventListener("pagehide", leaveAll);
  // On a phone, this can be the last sign of life of a page.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leaveAll();
    else retryAll();
  });
  window.addEventListener("online", retryAll);
  window.addEventListener("focus", retryAll);
  window.addEventListener("beforeunload", (event) => {
    if ([...savers.values()].some((saver) => saver.isAtRisk)) event.preventDefault();
  });
}

/** The saver of this title, which goes on where it was when the title is opened again. */
export function getNoteSaver(title: NoteTitle, page: NotePage): NoteSaver {
  if (typeof window === "undefined") return new NoteSaver(title, page);

  let saver = savers.get(keyOf(title));
  if (saver) {
    saver.open(page);
  } else {
    if (savers.size === 0) watchPage();
    saver = new NoteSaver(title, page);
    savers.set(keyOf(title), saver);
    const draft = readDraft(title);
    if (draft) saver.resume(draft);
  }
  return saver;
}
