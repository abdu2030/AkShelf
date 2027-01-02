import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const calendarLink = {
    upsert: vi.fn(),
    deleteMany: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  };
  const securityEvent = { create: vi.fn() };
  return {
    calendarLink,
    securityEvent,
    $transaction: (run: (tx: object) => unknown) => run({ calendarLink, securityEvent }),
  };
});
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/db/retry", () => ({ withDbRetry: (run: () => unknown) => run() }));

import { findCalendarOwner, makeCalendarLink, removeCalendarLink } from "./calendar-link";

const client = { device: "Firefox on Windows", clientHash: "abc" };
const now = new Date("2027-01-02T12:00:00Z");

describe("the calendar link", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.calendarLink.updateMany.mockResolvedValue({ count: 1 });
  });

  it("has a new secret every time, and the database never sees it", async () => {
    const tokens = [
      await makeCalendarLink("owner", client),
      await makeCalendarLink("owner", client),
    ];
    expect(tokens[0]).toMatch(/^[\w-]{43}$/);
    expect(tokens[1]).not.toBe(tokens[0]);
    const saved = JSON.stringify(db.calendarLink.upsert.mock.calls);
    for (const token of tokens) expect(saved).not.toContain(token);
  });

  it("replaces the one before, and is written in the security log", async () => {
    await makeCalendarLink("owner", client);
    const [{ where, update }] = db.calendarLink.upsert.mock.calls[0];
    expect(where).toEqual({ userId: "owner" });
    expect(update).toEqual({
      tokenHash: expect.stringMatching(/^[\da-f]{64}$/),
      createdAt: expect.any(Date),
      lastReadAt: null,
    });
    expect(db.securityEvent.create).toHaveBeenCalledExactlyOnceWith({
      data: { userId: "owner", type: "calendar_link_made", ...client },
    });
  });

  it("is found again by its secret", async () => {
    const token = await makeCalendarLink("owner", client);
    const { tokenHash } = db.calendarLink.upsert.mock.calls[0][0].update;
    db.calendarLink.findUnique.mockResolvedValue({ userId: "owner", lastReadAt: null });
    expect(await findCalendarOwner(token, now)).toBe("owner");
    expect(db.calendarLink.findUnique).toHaveBeenCalledWith({ where: { tokenHash } });
    expect(db.calendarLink.updateMany).toHaveBeenCalledWith({
      where: { tokenHash },
      data: { lastReadAt: now },
    });
  });

  it("leads to nobody if it was never made or has ended", async () => {
    db.calendarLink.findUnique.mockResolvedValue(null);
    expect(await findCalendarOwner("a".repeat(43), now)).toBeNull();
    expect(db.calendarLink.updateMany).not.toHaveBeenCalled();
  });

  it.each(["", "a", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}%`, `${"a".repeat(43)}\n`])(
    "does not ask the database about %j",
    async (token) => {
      expect(await findCalendarOwner(token, now)).toBeNull();
      expect(db.calendarLink.findUnique).not.toHaveBeenCalled();
    },
  );

  it("saves the last visit once an hour, and does without if that fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const visited = (time: string) =>
      db.calendarLink.findUnique.mockResolvedValue({ userId: "owner", lastReadAt: new Date(time) });
    visited("2027-01-02T11:30:00Z");
    await findCalendarOwner("a".repeat(43), now);
    expect(db.calendarLink.updateMany).not.toHaveBeenCalled();

    visited("2027-01-02T10:59:00Z");
    db.calendarLink.updateMany.mockRejectedValue(new Error("gone"));
    expect(await findCalendarOwner("a".repeat(43), now)).toBe("owner");
    expect(db.calendarLink.updateMany).toHaveBeenCalledOnce();
  });

  it("writes in the log that it was turned off, but only if there was one", async () => {
    db.calendarLink.deleteMany.mockResolvedValue({ count: 0 });
    await removeCalendarLink("owner", client);
    expect(db.securityEvent.create).not.toHaveBeenCalled();
    db.calendarLink.deleteMany.mockResolvedValue({ count: 1 });
    await removeCalendarLink("owner", client);
    expect(db.calendarLink.deleteMany).toHaveBeenCalledWith({ where: { userId: "owner" } });
    expect(db.securityEvent.create).toHaveBeenCalledExactlyOnceWith({
      data: { userId: "owner", type: "calendar_link_removed", ...client },
    });
  });
});
