import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import {
  changeAndEndOthers,
  checkSession,
  endDevice,
  endOtherDevices,
  endSession,
  listDevices,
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
      findMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      updateManyAndReturn: vi.fn(),
    },
    securityEvent: { create: vi.fn(), deleteMany: vi.fn() },
  };
  return { prisma };
});

const db = vi.mocked(prisma.authSession);
const MINUTE = 60_000;
const withPassword = { storedHash: "hash-1", secondStep: "not-needed" } as const;
const client = { device: "Firefox on Windows", clientHash: "here" };
/** What was written in the security log. */
const logged = () => vi.mocked(prisma.securityEvent.create).mock.calls.map(([{ data }]) => data);
const row = (changes = {}) =>
  ({
    userId: "owner",
    revokedAt: null,
    createdAt: new Date(),
    lastSeenAt: new Date(),
    ...changes,
  }) as never;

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

    expect(await startSession("owner", withPassword, client)).toBe(id);

    expect(db.create.mock.calls[0][0].data).toEqual({
      userId: "owner",
      device: "Firefox on Windows",
    });
    expect(db.deleteMany).toHaveBeenCalledWith({
      where: { userId: "owner", lastSeenAt: { lt: new Date("2026-12-05T10:00:00Z") } },
    });
    expect(prisma.securityEvent.deleteMany).toHaveBeenCalledWith({
      where: { userId: "owner", occurredAt: { lt: new Date("2026-01-05T10:00:00Z") } },
    });
  });

  it.each([
    ["not-needed", "signed_in"],
    ["app-code", "signed_in_with_code"],
    ["recovery-code", "signed_in_with_recovery_code"],
  ] as const)("writes in the log how the owner got in: %s", async (secondStep, type) => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ passwordHash: "hash-1" }]);
    db.create.mockResolvedValue({ id } as never);

    await startSession("owner", { storedHash: "hash-1", secondStep }, client);
    expect(logged()).toEqual([{ userId: "owner", type, ...client }]);
  });
});

describe("startSession after a password change", () => {
  it.each([
    ["changed", [{ passwordHash: "hash-2" }]],
    ["the user is gone", []],
  ])("records nothing when %s", async (_, stored) => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue(stored);

    expect(await startSession("owner", withPassword, client)).toBeNull();
    expect(db.create).not.toHaveBeenCalled();
    expect(logged()).toEqual([]);
  });

  it("needs a code if two-factor sign-in was turned on while the password was checked", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ passwordHash: "hash-1" }]);
    vi.mocked(prisma.twoFactor.findUnique).mockResolvedValue({ enabledAt: new Date() } as never);
    db.create.mockResolvedValue({ id } as never);

    expect(await startSession("owner", withPassword, client)).toBeNull();
    const withCode = { ...withPassword, secondStep: "app-code" } as const;
    expect(await startSession("owner", withCode, client)).toBe(id);
  });

  it("works for an owner whose password is still the configured one", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ passwordHash: null }]);
    db.create.mockResolvedValue({ id } as never);

    expect(await startSession("owner", { ...withPassword, storedHash: null }, client)).toBe(id);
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
    // In use all the time, perhaps by someone who copied the cookie.
    ["older than 90 days", row({ createdAt: new Date("2026-10-07T09:59:00Z") })],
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

    db.updateManyAndReturn.mockResolvedValue([{ userId: "owner", device: null }] as never);
    await endSession(id, client);
    expect(db.updateManyAndReturn.mock.calls[0][0]).toMatchObject({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    expect(logged()).toEqual([{ userId: "owner", type: "signed_out", ...client }]);

    db.findUnique.mockResolvedValue(row({ revokedAt: new Date() }));
    expect(await checkSession(id, "owner")).toBe("ended");
  });

  it("ignores a cookie without a session, and one that has ended", async () => {
    await endSession(undefined, client);
    expect(db.updateManyAndReturn).not.toHaveBeenCalled();

    db.updateManyAndReturn.mockResolvedValue([]);
    await endSession(id, client);
    expect(logged()).toEqual([]);
  });
});

describe("devices", () => {
  it("lists what is signed in and whose cookie has not expired", async () => {
    db.findMany.mockResolvedValue([]);
    await listDevices("owner");
    expect(db.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        userId: "owner",
        revokedAt: null,
        createdAt: { gt: new Date("2026-10-07T10:00:00Z") },
        lastSeenAt: { gt: new Date("2026-12-06T10:00:00Z") },
      },
    });
  });

  it("signs out another device of the owner at once, and names it in the log", async () => {
    db.findUnique.mockResolvedValue(row());
    expect(await checkSession(id, "owner")).toBe("active");

    const phone = { userId: "owner", device: "Safari on iPhone" };
    db.updateManyAndReturn.mockResolvedValue([phone] as never);
    expect(await endDevice("owner", id, client)).toBe(true);
    // Not a device of somebody else.
    expect(db.updateManyAndReturn.mock.calls[0][0]?.where).toEqual({
      id,
      userId: "owner",
      revokedAt: null,
    });
    expect(logged()).toEqual([
      { type: "device_signed_out", clientHash: client.clientHash, ...phone },
    ]);

    db.findUnique.mockResolvedValue(row({ revokedAt: new Date() }));
    expect(await checkSession(id, "owner")).toBe("ended");
  });

  it("writes nothing for a device that was signed out already", async () => {
    db.updateManyAndReturn.mockResolvedValue([]);
    expect(await endDevice("owner", id, client)).toBe(false);
    expect(logged()).toEqual([]);
  });

  it("signs out all others with one entry", async () => {
    const newId = await endOtherDevices("owner", "this-one", client);
    expect(newId).toMatch(/^[0-9a-f-]{36}$/);
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { userId: "owner", revokedAt: null, id: { not: "this-one" } },
      data: { revokedAt: new Date() },
    });
    expect(logged()).toEqual([{ userId: "owner", type: "other_devices_signed_out", ...client }]);
  });
});

describe("replacePassword", () => {
  const change = { userId: "owner", storedHash: "hash-1", newHash: "hash-2", client };

  it("saves the password and ends every other session at once", async () => {
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 1 });
    db.findUnique.mockResolvedValue(row());
    expect(await checkSession(id, "owner")).toBe("active");

    const newId = await replacePassword({ ...change, sessionId: "this-one" });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "owner", passwordHash: "hash-1" },
      data: { passwordHash: "hash-2" },
    });
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { userId: "owner", revokedAt: null, id: { not: "this-one" } },
      data: { revokedAt: new Date() },
    });
    expect(logged()).toEqual([{ userId: "owner", type: "password_changed", ...client }]);

    // The old id, which a copy of this browser's cookie holds, belongs to no session any more.
    expect(db.updateMany).toHaveBeenLastCalledWith({
      where: { id: "this-one", userId: "owner", revokedAt: null },
      data: { id: newId },
    });
    expect(newId).toMatch(/^[0-9a-f-]{36}$/);

    // Although the last answer was remembered.
    db.findUnique.mockResolvedValue(row({ revokedAt: new Date() }));
    expect(await checkSession(id, "owner")).toBe("ended");
  });

  it("changes nothing when the password was replaced in the meantime", async () => {
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 0 });

    expect(await replacePassword({ ...change, sessionId: "this-one" })).toBeNull();
    expect(db.updateMany).not.toHaveBeenCalled();
    expect(logged()).toEqual([]);
  });
});

describe("changeAndEndOthers", () => {
  it("makes sign-ins wait before it changes anything", async () => {
    const change = vi.fn().mockResolvedValue(true);
    expect(await changeAndEndOthers("owner", "this-one", change)).not.toBeNull();

    const [lock] = vi.mocked(prisma.$queryRaw).mock.calls[0] as unknown as [string[]];
    expect(lock.join("?")).toContain("FOR UPDATE");
    const order = [vi.mocked(prisma.$queryRaw), change, db.updateMany].map(
      (step) => step.mock.invocationCallOrder[0],
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
