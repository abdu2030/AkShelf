import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { codeAt } from "./totp";
import { acceptCode, isAppConnected, removeApp, startSetup } from "./two-factor";
import { decrypt } from "@/lib/security/encryption";

type Row = { userId: string; secretEncrypted: string; lastUsedStep: number | null };

/** Stands in for the table two_factor: just enough of Prisma for the queries used here. */
const table = vi.hoisted(() => ({ rows: new Map<string, Row>() }));
vi.mock("@/lib/db", () => {
  const { rows } = table;
  return {
    prisma: {
      $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
      twoFactor: {
        findUnique: async ({ where }: { where: Row }) => rows.get(where.userId) ?? null,
        deleteMany: async ({ where }: { where: Partial<Row> & { userId: string } }) => {
          const row = rows.get(where.userId);
          const isMatch = row && (!("lastUsedStep" in where) || row.lastUsedStep === null);
          return { count: isMatch && rows.delete(where.userId) ? 1 : 0 };
        },
        createMany: async ({ data }: { data: Omit<Row, "lastUsedStep"> }) => {
          if (rows.has(data.userId)) return { count: 0 };
          rows.set(data.userId, { ...data, lastUsedStep: null });
          return { count: 1 };
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: Row & { OR: [unknown, { lastUsedStep: { lt: number } }] };
          data: { lastUsedStep: number };
        }) => {
          const row = rows.get(where.userId);
          const isNewer =
            row?.secretEncrypted === where.secretEncrypted &&
            (row.lastUsedStep === null || row.lastUsedStep < where.OR[1].lastUsedStep.lt);
          if (isNewer) rows.set(row.userId, { ...row, ...data });
          return { count: isNewer ? 1 : 0 };
        },
      },
    },
  };
});

const STEP = 60_000_000;
/** What the app of the user shows. */
const codeOf = (userId: string, offset = 0) =>
  codeAt(
    decrypt(table.rows.get(userId)!.secretEncrypted, `two-factor:${userId}`),
    Math.floor(Date.now() / 30_000) + offset,
  );

describe("authenticator app", () => {
  beforeEach(() => {
    table.rows.clear();
    vi.stubEnv("ENCRYPTION_KEY", "a-key-for-tests-with-enough-characters");
    vi.useFakeTimers({ now: STEP * 30_000 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("is connected once a code from it was accepted", async () => {
    expect(await isAppConnected("u1")).toBe(false);
    const setup = await startSetup("u1", "owner@example.com");
    expect(setup?.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup?.link).toContain(`secret=${setup?.secret}`);
    expect(await isAppConnected("u1")).toBe(false);

    expect(await acceptCode("u1", codeOf("u1"))).toBe(true);
    expect(await isAppConnected("u1")).toBe(true);
  });

  it("accepts every code once, and none that is older", async () => {
    await startSetup("u1", "owner@example.com");
    const [older, code, newer] = [codeOf("u1", -1), codeOf("u1"), codeOf("u1", 1)];

    // Sent twice at the same time.
    const both = await Promise.all([acceptCode("u1", code), acceptCode("u1", code)]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await acceptCode("u1", code)).toBe(false);
    expect(await acceptCode("u1", older)).toBe(false);
    expect(await acceptCode("u1", newer)).toBe(true);
  });

  it("refuses codes of nobody, and of another user", async () => {
    await startSetup("u1", "owner@example.com");
    await startSetup("u2", "other@example.com");
    expect(await acceptCode("u3", "123456")).toBe(false);
    expect(await acceptCode("u1", codeOf("u2"))).toBe(false);
  });

  it("starts over with a new secret until an app is connected", async () => {
    const first = await startSetup("u1", "owner@example.com");
    const oldCode = codeOf("u1");
    const second = await startSetup("u1", "owner@example.com");
    expect(second?.secret).not.toBe(first?.secret);
    expect(await acceptCode("u1", oldCode)).toBe(false);

    await acceptCode("u1", codeOf("u1"));
    const { secretEncrypted } = table.rows.get("u1")!;
    expect(await startSetup("u1", "owner@example.com")).toBeNull();
    expect(table.rows.get("u1")!.secretEncrypted).toBe(secretEncrypted);

    await removeApp("u1");
    expect(await isAppConnected("u1")).toBe(false);
    expect(await startSetup("u1", "owner@example.com")).not.toBeNull();
  });

  it("stores the secret encrypted", async () => {
    const setup = await startSetup("u1", "owner@example.com");
    const stored = table.rows.get("u1")!.secretEncrypted;
    expect(stored).toMatch(/^v1\./);
    expect(stored).not.toContain(setup!.secret);
  });

  it("draws the QR code with an empty border", async () => {
    const { qr } = (await startSetup("u1", "owner@example.com"))!;
    const corners = qr.path.match(/M\d+ \d+/g)!.map((at) => at.slice(1).split(" ").map(Number));
    expect(corners[0]).toEqual([4, 4]);
    expect(Math.max(...corners.flat())).toBe(qr.size - 5);
  });
});
