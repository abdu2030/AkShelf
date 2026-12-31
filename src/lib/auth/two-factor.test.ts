import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { codeAt } from "./totp";
import {
  acceptCode,
  checkSecondStep,
  getTwoFactorState,
  removeApp,
  replaceRecoveryCodes,
  startSetup,
  turnOn,
  UnreadableSecretError,
} from "./two-factor";
import { recordChange, recordRefusal } from "@/lib/auth/security-log";
import { decrypt } from "@/lib/security/encryption";
import { claimAttempt, clearAttempts, releaseAttempt } from "@/lib/security/login-throttle";

type Row = {
  userId: string;
  secretEncrypted: string;
  lastUsedStep: number | null;
  enabledAt: Date | null;
  recoveryCodeHashes: string[];
};

vi.mock("@/lib/security/login-throttle", async (original) => ({
  ...(await original<typeof import("@/lib/security/login-throttle")>()),
  claimAttempt: vi.fn(),
  clearAttempts: vi.fn(),
  releaseAttempt: vi.fn(),
}));
vi.mock("@/lib/auth/session-store", async () => {
  const { prisma } = await import("@/lib/db");
  return {
    changeAndEndOthers: vi.fn(async (_user, _id, change: (tx: unknown) => unknown) =>
      (await change(prisma)) ? "new-id" : null,
    ),
  };
});

/** Stands in for the table two_factor: just enough of Prisma for the queries used here. */
const table = vi.hoisted(() => ({ rows: new Map<string, Row>() }));
vi.mock("@/lib/db", () => {
  const { rows } = table;
  const prisma = {
    $transaction: (queries: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)) =>
      typeof queries === "function" ? queries(prisma) : Promise.all(queries),
    twoFactor: {
      findUnique: async ({ where }: { where: Row }) => rows.get(where.userId) ?? null,
      deleteMany: async ({ where }: { where: Partial<Row> & { userId: string } }) => {
        const row = rows.get(where.userId);
        const isMatch =
          row &&
          (!("lastUsedStep" in where) || row.lastUsedStep === null) &&
          (!("enabledAt" in where) || row.enabledAt !== null);
        return { count: isMatch && rows.delete(where.userId) ? 1 : 0 };
      },
      createMany: async ({ data }: { data: Omit<Row, "lastUsedStep"> }) => {
        if (rows.has(data.userId)) return { count: 0 };
        rows.set(data.userId, {
          ...data,
          lastUsedStep: null,
          enabledAt: null,
          recoveryCodeHashes: [],
        });
        return { count: 1 };
      },
      updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        const row = rows.get(where.userId);
        const { secretEncrypted, OR, lastUsedStep, enabledAt, recoveryCodeHashes } = where;
        const isMatch =
          row &&
          (!secretEncrypted || row.secretEncrypted === secretEncrypted) &&
          (!OR || row.lastUsedStep === null || row.lastUsedStep < OR[1].lastUsedStep.lt) &&
          (!lastUsedStep || row.lastUsedStep !== null) &&
          (enabledAt === undefined || (row.enabledAt === null) === (enabledAt === null)) &&
          (!recoveryCodeHashes || row.recoveryCodeHashes.length > 0);
        if (isMatch) rows.set(row.userId, { ...row, ...data });
        return { count: isMatch ? 1 : 0 };
      },
    },
    // Only for deleting a recovery code.
    $executeRaw: async (_sql: unknown, hash: string, userId: string) => {
      const row = rows.get(userId);
      if (!row?.recoveryCodeHashes.includes(hash)) return 0;
      const recoveryCodeHashes = row.recoveryCodeHashes.filter((stored) => stored !== hash);
      rows.set(userId, { ...row, recoveryCodeHashes });
      return 1;
    },
  };
  return { prisma };
});
vi.mock("@/lib/auth/security-log", () => ({ recordChange: vi.fn(), recordRefusal: vi.fn() }));
const client = { device: "Firefox on Windows", clientHash: "here" };
/** What was written in the security log since the last time. */
const newEntries = () => {
  const calls = [
    ...vi.mocked(recordChange).mock.calls.map(([, , type]) => type),
    ...vi.mocked(recordRefusal).mock.calls.map(([, type]) => type),
  ];
  vi.mocked(recordChange).mockClear();
  vi.mocked(recordRefusal).mockClear();
  return calls;
};

type Where = {
  userId: string;
  secretEncrypted?: string;
  OR?: [unknown, { lastUsedStep: { lt: number } }];
  lastUsedStep?: { not: null };
  enabledAt?: { not: null } | null;
  recoveryCodeHashes?: { isEmpty: false };
};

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
    vi.clearAllMocks();
    vi.mocked(claimAttempt).mockResolvedValue({ isLast: false });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("is connected once a code from it was accepted", async () => {
    expect((await getTwoFactorState("u1")).status).toBe("off");
    const setup = await startSetup("u1", "owner@example.com");
    expect(setup?.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup?.link).toContain(`secret=${setup?.secret}`);
    expect((await getTwoFactorState("u1")).status).toBe("off");

    expect(await acceptCode("u1", codeOf("u1"))).toBe(true);
    expect((await getTwoFactorState("u1")).status).toBe("connected");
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

    await removeApp("u1", client);
    expect((await getTwoFactorState("u1")).status).toBe("off");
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

  describe("at sign in", () => {
    /** Goes through the setup and returns the recovery codes. The clock moves on to new codes. */
    async function setUp(userId = "u1") {
      await startSetup(userId, "owner@example.com");
      await acceptCode(userId, codeOf(userId));
      const codes = await replaceRecoveryCodes(userId, { isOn: false }, client);
      await turnOn(userId, "session-1", client);
      vi.advanceTimersByTime(60_000);
      return codes!;
    }

    it("is asked for only once it was turned on, which needs recovery codes", async () => {
      expect(await checkSecondStep("u1", "123456", client)).toBe("not-needed");
      await startSetup("u1", "owner@example.com");
      expect(await replaceRecoveryCodes("u1", { isOn: false }, client)).toBeNull();
      await acceptCode("u1", codeOf("u1"));
      expect(await turnOn("u1", "session-1", client)).toBeNull();
      expect(await checkSecondStep("u1", undefined, client)).toBe("not-needed");

      expect(await replaceRecoveryCodes("u1", { isOn: false }, client)).toHaveLength(10);
      expect(await turnOn("u1", "session-1", client)).not.toBeNull();
      expect(await getTwoFactorState("u1")).toEqual({ status: "on", recoveryCodesLeft: 10 });
      expect(await checkSecondStep("u1", undefined, client)).toBe("missing");
      expect(await checkSecondStep("u1", " - ", client)).toBe("missing");
      expect(claimAttempt).not.toHaveBeenCalled();
    });

    it("writes every change in the log", async () => {
      await setUp();
      expect(newEntries()).toEqual(["app_connected", "two_factor_on"]);
      await replaceRecoveryCodes("u1", { isOn: true }, client);
      expect(newEntries()).toEqual(["recovery_codes_renewed"]);
      await removeApp("u1", client);
      expect(newEntries()).toEqual(["two_factor_off"]);

      // Nothing happens, so nothing is written.
      await removeApp("u1", client);
      await turnOn("u1", "session-1", client);
      await replaceRecoveryCodes("u1", { isOn: true }, client);
      expect(newEntries()).toEqual([]);

      await startSetup("u1", "owner@example.com");
      await acceptCode("u1", codeOf("u1"));
      await removeApp("u1", client);
      expect(newEntries()).toEqual(["app_removed"]);
    });

    it("writes every refusal in the log", async () => {
      const codes = await setUp();
      const wrongCode = codeOf("u1", -9);
      newEntries();

      await checkSecondStep("u1", "", client);
      expect(newEntries()).toEqual(["code_missing"]);
      await checkSecondStep("u1", wrongCode, client);
      expect(newEntries()).toEqual(["wrong_code"]);
      vi.mocked(claimAttempt).mockResolvedValueOnce({ isLast: true });
      await checkSecondStep("u1", wrongCode, client);
      expect(newEntries()).toEqual(["wrong_code", "codes_blocked"]);
      await checkSecondStep("u1", "not-a-code", client);
      expect(newEntries()).toEqual(["wrong_recovery_code"]);
      expect(recordRefusal).not.toHaveBeenCalled();

      // Signing in is written together with the session.
      await checkSecondStep("u1", codes[0], client);
      vi.mocked(claimAttempt).mockResolvedValueOnce({ isLast: true });
      await checkSecondStep("u1", codeOf("u1"), client);
      expect(newEntries()).toEqual([]);
    });

    it("accepts a code from the app once", async () => {
      await setUp();
      const code = codeOf("u1");
      expect(await checkSecondStep("u1", `${code.slice(0, 3)} ${code.slice(3)}`, client)).toBe(
        "app-code",
      );
      expect(clearAttempts).toHaveBeenCalledTimes(1);
      expect(await checkSecondStep("u1", code, client)).toBe("wrongCode");
      expect(clearAttempts).toHaveBeenCalledTimes(1);
    });

    it("accepts every recovery code once, also when it is sent twice at once", async () => {
      const codes = await setUp();
      const both = await Promise.all([1, 2].map(() => checkSecondStep("u1", codes[0], client)));
      expect(both.sort()).toEqual(["recovery-code", "wrongRecoveryCode"]);
      expect((await getTwoFactorState("u1")).recoveryCodesLeft).toBe(9);

      expect(await checkSecondStep("u1", codes[9].toLowerCase().replaceAll("-", ""), client)).toBe(
        "recovery-code",
      );
      const others = await setUp("u2");
      expect(await checkSecondStep("u1", others[1], client)).toBe("wrongRecoveryCode");
    });

    it("still accepts recovery codes after too many wrong codes", async () => {
      const codes = await setUp();
      vi.mocked(claimAttempt).mockResolvedValue(null);
      expect(await checkSecondStep("u1", codeOf("u1"), client)).toBe("throttled");
      expect(await checkSecondStep("u1", codes[0], client)).toBe("recovery-code");
    });

    it("still accepts recovery codes when the key is lost", async () => {
      const codes = await setUp();
      const code = codeOf("u1");
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.stubEnv("ENCRYPTION_KEY", "another-key-with-more-than-enough-characters");

      expect(await getTwoFactorState("u1")).toEqual({
        status: "unreadable",
        recoveryCodesLeft: 10,
      });
      expect(await checkSecondStep("u1", code, client)).toBe("unreadable");
      expect(releaseAttempt).toHaveBeenCalledTimes(1);
      await expect(acceptCode("u1", code)).rejects.toBeInstanceOf(UnreadableSecretError);
      expect(await checkSecondStep("u1", codes[0], client)).toBe("recovery-code");
    });

    it("replaces the old recovery codes", async () => {
      const [old] = await setUp();
      expect(await replaceRecoveryCodes("u1", { isOn: false }, client)).toBeNull();
      const [fresh] = (await replaceRecoveryCodes("u1", { isOn: true }, client))!;
      expect(await checkSecondStep("u1", old, client)).toBe("wrongRecoveryCode");
      expect(await checkSecondStep("u1", fresh, client)).toBe("recovery-code");
    });

    it("stores no recovery code in plain text", async () => {
      const codes = await setUp();
      const stored = JSON.stringify(table.rows.get("u1"));
      for (const code of codes) {
        expect(stored).not.toContain(code);
        expect(stored).not.toContain(code.replaceAll("-", ""));
      }
    });
  });
});
