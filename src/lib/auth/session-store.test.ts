import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import {
  changeAndEndOthers,
  checkSession,
  endSession,
  replacePassword,
  startSession,
} from "./session-store";

vi.mock("@/lib/db", () => {
  const prisma = {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    user: { updateMany: vi.fn() },
    twoFactor: { findUnique: vi.fn() },
    authSession: {
      create: vi.fn(),
      deleteMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  };
  return { prisma };
});

const db = vi.mocked(prisma.authSession);
const MINUTE = 60_000;
const withPassword = { storedHash: "hash-1", hasSecondStep: false };
const row = (changes = {}) =>
  ({ userId: "owner", revokedAt: null, lastSeenAt: new Date(), ...changes }) as never;

// Answers are remembered per id, so every test uses its own.
let nextId = 0;
let id = "";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date("2027-01-05T10:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  db.updateMany.mockResolvedValue({ count: 1 });
  vi.mocked(prisma.$transaction).mockImplementation(async (run) => run(prisma as never));
  id = `session-${nextId++}`;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("startSession", () => {
  it("records the device and forgets sign-ins whose cookie has expired", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ passwordHash: "hash-1" }]);
    db.create.mockResolvedValue({ id } as never);

    const firefox = "Mozilla/5.0 (Windows NT 10.0) Firefox/146.0";
    expect(await startSession("owner", withPassword, firefox)).toBe(id);

    expect(db.create.mock.calls[0][0].data).toEqual({
      userId: "owner",
      device: "Firefox on Windows",
    });
    expect(db.deleteMany).toHaveBeenCalledWith({
      where: { userId: "owner", lastSeenAt: { lt: new Date("2026-12-05T10:00:00Z") } },
    });
  });
});

describe("startSession after a password change", () => {
  it.each([
    ["changed", [{ passwordHash: "hash-2" }]],
    ["the user is gone", []],
  ])("records nothing when %s", async (_, stored) => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue(stored);

    expect(await startSession("owner", withPassword, null)).toBeNull();
    expect(db.create).not.toHaveBeenCalled();
  });

  it("needs a code if two-factor sign-in was turned on while the password was checked", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ passwordHash: "hash-1" }]);
    vi.mocked(prisma.twoFactor.findUnique).mockResolvedValue({ enabledAt: new Date() } as never);
    db.create.mockResolvedValue({ id } as never);

    expect(await startSession("owner", withPassword, null)).toBeNull();
    expect(await startSession("owner", { ...withPassword, hasSecondStep: true }, null)).toBe(id);
  });

  it("works for an owner whose password is still the configured one", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ passwordHash: null }]);
    db.create.mockResolvedValue({ id } as never);

    expect(await startSession("owner", { ...withPassword, storedHash: null }, null)).toBe(id);
  });
});

describe("checkSession", () => {
  it("accepts a recorded session of the same user", async () => {
    db.findUnique.mockResolvedValue(row());
    expect(await checkSession(id, "owner")).toBe("active");
  });

  it.each([
    ["unknown", null],
    ["revoked", row({ revokedAt: new Date() })],
    ["someone else's", row({ userId: "another-user" })],
  ])("ends a session that is %s", async (_, stored) => {
    db.findUnique.mockResolvedValue(stored);
    expect(await checkSession(id, "owner")).toBe("ended");
  });

  it("ends a cookie from before sessions were recorded, without asking the database", async () => {
    expect(await checkSession(undefined, "owner")).toBe("ended");
    expect(db.findUnique).not.toHaveBeenCalled();
  });

  it("asks once for all the requests of one click, and again after five seconds", async () => {
    db.findUnique.mockResolvedValue(row());
    await Promise.all(Array.from({ length: 20 }, () => checkSession(id, "owner")));
    expect(db.findUnique).toHaveBeenCalledTimes(1);

    db.findUnique.mockResolvedValue(row({ revokedAt: new Date() }));
    vi.advanceTimersByTime(5001);
    expect(await checkSession(id, "owner")).toBe("ended");
  });

  it("does not call a session ended because the database is down", async () => {
    db.findUnique.mockRejectedValue(new Error("Query failed"));
    expect(await checkSession(id, "owner")).toBe("unverified");
    // The page behind the proxy asks right away and must not wait for the same failure again.
    expect(await checkSession(id, "owner")).toBe("unverified");
    expect(db.findUnique).toHaveBeenCalledTimes(1);

    db.findUnique.mockResolvedValue(row());
    vi.advanceTimersByTime(1001);
    expect(await checkSession(id, "owner")).toBe("active");
  });

  it("saves when a session was last seen, but not on every request", async () => {
    db.findUnique.mockResolvedValue(row({ lastSeenAt: new Date(Date.now() - 4 * MINUTE) }));
    await checkSession(id, "owner");
    expect(db.updateMany).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2 * MINUTE);
    db.updateMany.mockRejectedValue(new Error("Query failed"));
    // Failing to save it does not matter to the visitor.
    expect(await checkSession(id, "owner")).toBe("active");
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { id },
      data: { lastSeenAt: new Date() },
    });
  });
});

describe("endSession", () => {
  it("takes effect at once, although the last answer was remembered", async () => {
    db.findUnique.mockResolvedValue(row());
    expect(await checkSession(id, "owner")).toBe("active");

    await endSession(id);
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    db.findUnique.mockResolvedValue(row({ revokedAt: new Date() }));
    expect(await checkSession(id, "owner")).toBe("ended");
  });

  it("ignores a cookie without a session", async () => {
    await endSession(undefined);
    expect(db.updateMany).not.toHaveBeenCalled();
  });
});

describe("replacePassword", () => {
  const change = { userId: "owner", storedHash: "hash-1", newHash: "hash-2" };

  it("saves the password and ends every other session at once", async () => {
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 1 });
    db.findUnique.mockResolvedValue(row());
    expect(await checkSession(id, "owner")).toBe("active");

    expect(await replacePassword({ ...change, keepSessionId: "this-one" })).toBe(true);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "owner", passwordHash: "hash-1" },
      data: { passwordHash: "hash-2" },
    });
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { userId: "owner", revokedAt: null, id: { not: "this-one" } },
      data: { revokedAt: new Date() },
    });

    // Although the last answer was remembered.
    db.findUnique.mockResolvedValue(row({ revokedAt: new Date() }));
    expect(await checkSession(id, "owner")).toBe("ended");
  });

  it("changes nothing when the password was replaced in the meantime", async () => {
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 0 });

    expect(await replacePassword({ ...change, keepSessionId: "this-one" })).toBe(false);
    expect(db.updateMany).not.toHaveBeenCalled();
  });
});

describe("changeAndEndOthers", () => {
  it("makes sign-ins wait before it changes anything", async () => {
    const change = vi.fn().mockResolvedValue(true);
    expect(await changeAndEndOthers("owner", "this-one", change)).toBe(true);

    const [lock] = vi.mocked(prisma.$queryRaw).mock.calls[0] as unknown as [string[]];
    expect(lock.join("?")).toContain("FOR UPDATE");
    const order = [vi.mocked(prisma.$queryRaw), change, db.updateMany].map(
      (step) => step.mock.invocationCallOrder[0],
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
