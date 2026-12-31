import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimAttempt,
  clearAttempts,
  getClientAddress,
  passwordGuessCounters,
  releaseAttempt,
  signInCodeCounters,
  signInCounters,
} from "./login-throttle";

type Row = { clientHash: string; failedCount: number; windowStartedAt: Date };

/** Stands in for login_attempts: just enough of Prisma for the queries of the throttle. */
const table = vi.hoisted(() => ({ rows: new Map<string, Row>(), isDown: false }));
vi.mock("@/lib/db", () => {
  type Args = { where: Record<string, never>; create: Row; update: Record<string, never> };
  type Expired = { windowStartedAt: { lte: Date }; NOT?: { clientHash: { startsWith: string } } };
  const query = (run: (args: Args) => unknown) => async (args: unknown) => {
    if (table.isDown) throw new Error("Query failed");
    return run(args as Args);
  };
  const { rows } = table;
  return {
    prisma: {
      loginAttempt: {
        findMany: query(({ where: { clientHash } }) =>
          [...rows.values()].filter((row) =>
            (clientHash as { in: string[] }).in.includes(row.clientHash),
          ),
        ),
        deleteMany: query(({ where: { clientHash, OR = [] } }) => {
          if (clientHash) rows.delete(clientHash);
          for (const [key, row] of rows) {
            const isExpired = (OR as Expired[]).some(
              ({ windowStartedAt, NOT }) =>
                row.windowStartedAt <= windowStartedAt.lte &&
                !(NOT && key.startsWith(NOT.clientHash.startsWith)),
            );
            if (isExpired) rows.delete(key);
          }
        }),
        upsert: query(({ create, update }) => {
          const stored = rows.get(create.clientHash);
          const row = stored
            ? {
                ...stored,
                failedCount: stored.failedCount + 1,
                windowStartedAt: (update.windowStartedAt as Date) ?? stored.windowStartedAt,
              }
            : create;
          rows.set(row.clientHash, row);
          return row;
        }),
        updateMany: query(({ where: { clientHash } }) => {
          const row = rows.get(clientHash);
          if (row?.failedCount) rows.set(clientHash, { ...row, failedCount: row.failedCount - 1 });
        }),
      },
    },
  };
});

const MINUTE = 60_000;
const visitor = signInCounters("203.0.113.9");
const fail = async (counters: typeof visitor, times: number) => {
  for (let i = 0; i < times; i++) expect(await claimAttempt(counters)).not.toBeNull();
};

describe("limit on wrong passwords", () => {
  beforeEach(() => {
    table.rows.clear();
    table.isDown = false;
    vi.useFakeTimers({ now: new Date("2027-01-06T10:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("blocks a visitor after five failures, and nobody else", async () => {
    await fail(visitor, 5);
    expect(await claimAttempt(visitor)).toBeNull();
    expect(await claimAttempt(signInCounters("198.51.100.4"))).not.toBeNull();
  });

  it("lets the visitor try again 15 minutes after the last failure", async () => {
    await fail(visitor, 4);
    vi.advanceTimersByTime(14 * MINUTE);
    await fail(visitor, 1);

    vi.advanceTimersByTime(14 * MINUTE);
    // Trying while blocked does not make it longer.
    expect(await claimAttempt(visitor)).toBeNull();
    vi.advanceTimersByTime(MINUTE);
    await fail(visitor, 5);
    expect(await claimAttempt(visitor)).toBeNull();
  });

  it("lets only five of many requests at once through", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => claimAttempt(visitor)));
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(results.filter((claim) => claim?.isLast)).toHaveLength(1);
  });

  it("says which attempt is the last one before the visitor, or everyone, is blocked", async () => {
    await fail(visitor, 4);
    expect(await claimAttempt(visitor)).toEqual({ isLast: true });

    for (let i = 5; i < 99; i++) {
      expect(await claimAttempt(signInCounters(`client-${i}`))).toEqual({ isLast: false });
    }
    expect(await claimAttempt(signInCounters("client-99"))).toEqual({ isLast: true });
  });

  it("forgets the failures after the right password", async () => {
    await fail(visitor, 5);
    await clearAttempts(visitor);
    await fail(visitor, 5);
  });

  it("limits guessing spread over many addresses, for 15 minutes", async () => {
    for (let i = 0; i < 100; i++) await fail(signInCounters(`client-${i}`), 1);
    expect(await claimAttempt(visitor)).toBeNull();

    vi.advanceTimersByTime(15 * MINUTE);
    expect(await claimAttempt(visitor)).not.toBeNull();
    // The hundred forged addresses are gone.
    expect(table.rows.size).toBe(2);
  });

  it("lets the owner in at home while strangers use up everyone's attempts", async () => {
    for (let i = 0; i < 100; i++) await fail(signInCounters(`client-${i}`), 1);
    expect(await claimAttempt(visitor)).toBeNull();

    const home = signInCounters("203.0.113.9", { isKnown: true });
    await fail(home, 5);
    // Someone else in that network cannot guess more often than anywhere else.
    expect(await claimAttempt(home)).toBeNull();
  });

  it("accepts 20 wrong codes a day, however they are spread", async () => {
    const codes = signInCodeCounters("owner");
    let compared = 0;
    for (let i = 0; i < 24 * 12; i++) {
      if (await claimAttempt(codes)) compared++;
      vi.advanceTimersByTime(5 * MINUTE);
      // Others who sign in clean up what has expired, but not this.
      await clearAttempts(signInCounters("198.51.100.4"));
      await claimAttempt(signInCounters("198.51.100.4"));
    }
    expect(compared).toBe(20);
    expect(await claimAttempt(codes)).not.toBeNull();
  });

  it("does not give someone who guesses codes new attempts when the owner signs in", async () => {
    const codes = signInCodeCounters("owner");
    let compared = 0;
    for (let i = 0; i < 40; i++) {
      if (await claimAttempt(codes)) compared++;
      // The owner types the right code.
      if (await claimAttempt(codes)) await clearAttempts(codes);
    }
    expect(compared).toBe(20);
  });

  it("does not add up single failures over days", async () => {
    for (let i = 0; i < 150; i++) {
      await fail(signInCounters(`bot-${i}`), 1);
      vi.advanceTimersByTime(10 * MINUTE);
    }
  });

  it("does not count sign-ins that worked, or a blocked visitor, towards everyone's limit", async () => {
    for (let i = 0; i < 150; i++) {
      await fail(visitor, 1);
      await clearAttempts(visitor);
    }
    await fail(visitor, 5);
    for (let i = 0; i < 150; i++) await claimAttempt(visitor);

    expect(await claimAttempt(signInCounters("198.51.100.4"))).not.toBeNull();
  });

  it("takes back an attempt that said nothing about the password", async () => {
    await fail(visitor, 5);
    await releaseAttempt(visitor);
    await fail(visitor, 1);
    expect(await claimAttempt(visitor)).toBeNull();
  });

  it("limits guesses in Settings per session, apart from signing in", async () => {
    const stolen = passwordGuessCounters("session-1");
    await fail(stolen, 5);

    expect(await claimAttempt(stolen)).toBeNull();
    expect(await claimAttempt(passwordGuessCounters("session-2"))).not.toBeNull();
    expect(await claimAttempt(visitor)).not.toBeNull();
  });

  it("lets nobody try while the database is away", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await fail(visitor, 1);
    table.isDown = true;

    await expect(claimAttempt(visitor)).rejects.toThrow("Query failed");
    // Neither of these may undo a sign-in that worked.
    await expect(clearAttempts(visitor)).resolves.toBeUndefined();
    await expect(releaseAttempt(visitor)).resolves.toBeUndefined();
  });

  it("stores no address, not even as a hash that can be looked up", async () => {
    await fail(visitor, 1);
    const stored = JSON.stringify([...table.rows.values()]);
    expect(stored).not.toContain("203.0.113.9");

    vi.stubEnv("AUTH_SECRET", "another-secret");
    expect(signInCounters("203.0.113.9")[0].key).not.toBe(visitor[0].key);
    vi.unstubAllEnvs();
  });
});

describe("getClientAddress", () => {
  beforeEach(() => vi.stubEnv("RENDER", undefined));
  afterEach(() => vi.unstubAllEnvs());

  it("tells visitors apart on Render, where the last hop is shared by everyone", () => {
    vi.stubEnv("RENDER", "true");
    const from = (visitor: string) =>
      getClientAddress(
        new Headers({
          "cf-connecting-ip": visitor,
          "x-forwarded-for": `${visitor}, 172.68.10.1, 10.210.5.4`,
        }),
      );
    expect(from("198.51.100.9")).toBe("198.51.100.9");
    expect(from("203.0.113.7")).toBe("203.0.113.7");
  });

  it("ignores the Cloudflare header on other hosts, where a visitor can forge it", () => {
    const headers = new Headers({
      "cf-connecting-ip": "6.6.6.6",
      "x-forwarded-for": "203.0.113.9",
    });
    expect(getClientAddress(headers)).toBe("203.0.113.9");
  });

  it("uses the hop added by the closest proxy, not a client-supplied one", () => {
    const headers = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" });
    expect(getClientAddress(headers)).toBe("203.0.113.9");
  });

  it("counts all addresses of one IPv6 connection as one visitor", () => {
    const from = (address: string) => getClientAddress(new Headers({ "x-forwarded-for": address }));
    const network = from("2001:db8:12:34::1");
    expect(network).toBe("2001:db8:12:34::/64");
    for (const same of [
      "2001:0DB8:0012:0034:ffff:ffff:ffff:ffff",
      "2001:db8:12:34:0:5efe:203.0.113.9",
      "2001:db8:12:34::1%eth0",
    ]) {
      expect(from(same)).toBe(network);
    }
    for (const other of ["2001:db8:12:35::1", "2001:db8:12::34", "2001:db8::", "::1"]) {
      expect(from(other)).not.toBe(network);
    }
    // An IPv4 address in the new way of writing. These share their first half.
    expect(from("::ffff:203.0.113.9")).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip and then to a shared bucket", () => {
    expect(getClientAddress(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(getClientAddress(new Headers())).toBe("unknown");
  });
});
