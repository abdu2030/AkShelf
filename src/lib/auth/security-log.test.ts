import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import {
  describeClient,
  isKnownNetwork,
  readSecurityLog,
  recordRefusal,
  toLogEntries,
} from "./security-log";

vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    securityEvent: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

const db = vi.mocked(prisma.securityEvent);
const NOON = new Date("2027-01-09T12:00:00Z").getTime();
const MINUTE = 60_000;
const client = { device: "Firefox on Windows", clientHash: "here" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOON });
  db.findFirst.mockResolvedValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("describeClient", () => {
  const from = (address: string) =>
    describeClient(
      new Headers({
        "x-forwarded-for": address,
        "user-agent": "Mozilla/5.0 (Windows NT 10.0) Firefox/146.0",
      }),
    );

  it("keeps a short device name and no address", () => {
    const { device, clientHash } = from("203.0.113.9");
    expect(device).toBe("Firefox on Windows");
    expect(clientHash).toMatch(/^[0-9a-f]{64}$/);
    expect(from("203.0.113.9").clientHash).toBe(clientHash);
    expect(from("203.0.113.10").clientHash).not.toBe(clientHash);
  });

  it("does not take two unknown addresses for the same one", () => {
    expect(describeClient(new Headers())).toEqual({ device: null, clientHash: null });
  });
});

describe("isKnownNetwork", () => {
  it("is one from which the owner got in, not one that was only refused", async () => {
    db.findFirst.mockResolvedValue(null);
    expect(await isKnownNetwork("owner@example.com", client)).toBe(false);
    expect(db.findFirst.mock.calls[0][0]?.where).toEqual({
      user: { email: "owner@example.com" },
      clientHash: client.clientHash,
      type: { startsWith: "signed_in" },
    });

    db.findFirst.mockResolvedValue({ id: "sign-in" } as never);
    expect(await isKnownNetwork("owner@example.com", client)).toBe(true);
    // Without an address, everyone would be the same visitor.
    expect(await isKnownNetwork("owner@example.com", { ...client, clientHash: null })).toBe(false);
  });
});

describe("recordRefusal", () => {
  const written = () => db.createMany.mock.calls.map(([args]) => args?.data as { id?: string });

  it("finds the owner by the address in the settings", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "owner" } as never);
    await recordRefusal({ email: "owner@example.com" }, "wrong_password", client);
    expect(written()).toEqual([{ userId: "owner", type: "wrong_password", ...client }]);
  });

  it("writes nothing before there is an owner", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    await recordRefusal({ email: "owner@example.com" }, "wrong_password", client);
    expect(db.createMany).not.toHaveBeenCalled();
  });

  it("keeps the newest hundred of that type", async () => {
    const occurredAt = new Date(NOON - 5 * MINUTE);
    db.findFirst.mockResolvedValue({ occurredAt } as never);
    await recordRefusal({ id: "owner" }, "wrong_code", client);

    const where = { userId: "owner", type: "wrong_code" };
    expect(db.findFirst.mock.calls[0][0]).toMatchObject({ where, skip: 100 });
    expect(db.deleteMany).toHaveBeenCalledWith({
      where: { ...where, occurredAt: { lte: occurredAt } },
    });
  });

  it("gives a missing code the same id for 15 minutes, so the database keeps one", async () => {
    const miss = (from = client) => recordRefusal({ id: "owner" }, "code_missing", from);
    await miss();
    vi.advanceTimersByTime(14 * MINUTE);
    await miss();
    await miss({ ...client, clientHash: "elsewhere" });
    vi.advanceTimersByTime(MINUTE);
    await miss();

    const [first, second, elsewhere, later] = written().map(({ id }) => id);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(new Set([first, elsewhere, later]).size).toBe(3);
    expect(db.createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true });
  });

  it("does not get in the way when the database is away", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.createMany.mockRejectedValue(new Error("Query failed"));
    await expect(recordRefusal({ id: "owner" }, "wrong_code", client)).resolves.toBeUndefined();
  });
});

describe("toLogEntries", () => {
  let nextId = 0;
  const event = (type: string, minutesAgo: number, from = client) => ({
    id: `event-${nextId++}`,
    type,
    occurredAt: new Date(NOON - minutesAgo * MINUTE),
    ...from,
  });
  const elsewhere = { device: "Chrome on Linux", clientHash: "elsewhere" };
  const read = (events: ReturnType<typeof event>[], here: string | null = "here") =>
    toLogEntries(events, here).map(({ type, count, isFromHere }) => [type, count, isFromHere]);

  it("shows repeated refusals as one, with the time of the last", () => {
    const events = [
      event("sign_in_blocked", 1, elsewhere),
      ...[1, 2, 3].map((minutes) => event("wrong_password", minutes, elsewhere)),
      event("wrong_password", 4),
      event("wrong_password", 90),
    ];
    expect(read(events)).toEqual([
      ["sign_in_blocked", 1, false],
      ["wrong_password", 3, false],
      ["wrong_password", 1, true],
      ["wrong_password", 1, true],
    ]);
    expect(toLogEntries(events, null)[1].occurredAt).toEqual(new Date(NOON - MINUTE));
  });

  it("never merges what the owner did", () => {
    expect(read([event("signed_in", 1), event("signed_in", 2)])).toHaveLength(2);
  });

  it("hides the missing code of a sign-in that was finished", () => {
    for (const type of ["signed_in_with_code", "signed_in_with_recovery_code"]) {
      expect(read([event(type, 1), event("code_missing", 2)])).toEqual([[type, 1, true]]);
    }
  });

  it.each([
    ["nobody signed in", []],
    ["someone else signed in", [event("signed_in_with_code", 1, elsewhere)]],
    ["it was finished much later", [event("signed_in_with_code", 0)]],
  ])("shows a missing code when %s", (reason, later) => {
    const missing = event("code_missing", reason.includes("later") ? 16 : 2);
    expect(read([...later, missing]).at(-1)?.[0]).toBe("code_missing");
  });

  it("does not take unknown addresses for the one in use", () => {
    expect(read([event("signed_in", 1, { ...client, clientHash: null as never })], null)).toEqual([
      ["signed_in", 1, false],
    ]);
  });
});

describe("readSecurityLog", () => {
  it("asks for one more than it shows, to know whether there are older ones", async () => {
    const events = [3, 2, 1].map((n) => ({
      id: `e${n}`,
      type: "signed_in",
      occurredAt: new Date(NOON),
      ...client,
    }));
    db.findMany.mockResolvedValue(events as never);

    const { entries, hasMore } = await readSecurityLog("owner", 2, client);
    expect(db.findMany.mock.calls[0][0]).toMatchObject({ where: { userId: "owner" }, take: 3 });
    expect(entries.map(({ id }) => id)).toEqual(["e3", "e2"]);
    expect(hasMore).toBe(true);
    expect((await readSecurityLog("owner", 3, client)).hasMore).toBe(false);
  });
});
