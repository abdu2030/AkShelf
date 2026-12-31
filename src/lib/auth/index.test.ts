import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { verifyOwnerCredentials } from "@/lib/auth/password";
import {
  LOGIN_THROTTLED_CODE,
  LOGIN_UNAVAILABLE_CODE,
  PasswordLookupError,
  SECOND_STEP_CODES,
  SessionLookupError,
} from "@/lib/auth/errors";
import { isKnownNetwork, recordRefusal } from "@/lib/auth/security-log";
import { readSessionCookie } from "@/lib/auth/session-cookie";
import { checkSession, endSession, startSession } from "@/lib/auth/session-store";
import { checkSecondStep } from "@/lib/auth/two-factor";
import { claimAttempt, clearAttempts, releaseAttempt } from "@/lib/security/login-throttle";

type Authorize = (credentials: unknown, request: Request) => Promise<unknown>;
type Callback = (message: Record<string, unknown>) => Promise<unknown>;
const captured = vi.hoisted(() => ({
  authorize: undefined as unknown,
  config: undefined as unknown,
}));

vi.mock("next-auth", () => ({
  default: (config: unknown) => {
    captured.config = config;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  },
  CredentialsSignin: class CredentialsSignin extends Error {},
}));
vi.mock("next-auth/providers/credentials", () => ({
  default: (provider: { authorize: unknown }) => {
    captured.authorize = provider.authorize;
    return provider;
  },
}));
vi.mock("@/lib/db", () => ({ prisma: { user: { upsert: vi.fn() } } }));
vi.mock("@/lib/auth/password", () => ({ verifyOwnerCredentials: vi.fn() }));
vi.mock("@/lib/security/login-throttle", async (original) => ({
  ...(await original<typeof import("@/lib/security/login-throttle")>()),
  claimAttempt: vi.fn(),
  clearAttempts: vi.fn(),
  releaseAttempt: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "Firefox/146.0" }),
}));
vi.mock("@/lib/auth/security-log", async (original) => ({
  ...(await original<typeof import("@/lib/auth/security-log")>()),
  isKnownNetwork: vi.fn(),
  recordRefusal: vi.fn(),
}));
vi.mock("@/lib/auth/session-cookie", () => ({ readSessionCookie: vi.fn() }));
vi.mock("@/lib/auth/two-factor", () => ({ checkSecondStep: vi.fn() }));
vi.mock("@/lib/auth/session-store", () => ({
  checkSession: vi.fn(),
  endSession: vi.fn(),
  startSession: vi.fn(),
  SESSION_MAX_AGE_SECONDS: 60,
}));

import { auth } from "./index";

const { callbacks, events } = captured.config as Record<string, Record<string, Callback>>;

// The address of the visitor is unknown in these tests.
const client = { device: "Firefox", clientHash: null };
/** What was written in the security log. */
const refusals = () => vi.mocked(recordRefusal).mock.calls.map(([, type]) => type);

const signInAs = (email: string, code?: string) =>
  (captured.authorize as Authorize)(
    { email, password: "a-test-password", code },
    new Request("http://localhost:3000/login", { headers: { "user-agent": "Firefox/146.0" } }),
  );

describe("owner sign in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(claimAttempt).mockResolvedValue({ isLast: false });
    vi.mocked(verifyOwnerCredentials).mockResolvedValue({ storedHash: "hash-1" });
    vi.mocked(checkSecondStep).mockResolvedValue("not-needed");
  });

  it("signs in as the stored owner and records the session", async () => {
    const owner = { id: "owner-1", email: "owner@akshelf.local" };
    vi.mocked(prisma.user.upsert).mockResolvedValue(owner as never);
    vi.mocked(startSession).mockResolvedValue("session-1");

    const user = await signInAs(owner.email);
    expect(user).toEqual({ ...owner, sessionId: "session-1" });
    expect(startSession).toHaveBeenCalledWith(
      "owner-1",
      { storedHash: "hash-1", secondStep: "not-needed" },
      client,
    );
    expect(clearAttempts).toHaveBeenCalledTimes(1);

    expect(await callbacks.jwt({ token: {}, user })).toEqual({
      id: "owner-1",
      sessionId: "session-1",
    });
  });

  it("passes on the code, and that it was right", async () => {
    vi.mocked(prisma.user.upsert).mockResolvedValue({ id: "owner-1" } as never);
    vi.mocked(checkSecondStep).mockResolvedValue("app-code");
    vi.mocked(startSession).mockResolvedValue("session-1");

    expect(await signInAs("owner@akshelf.local", "123456")).toMatchObject({ id: "owner-1" });
    expect(checkSecondStep).toHaveBeenCalledWith("owner-1", "123456", client);
    expect(startSession).toHaveBeenCalledWith(
      "owner-1",
      { storedHash: "hash-1", secondStep: "app-code" },
      client,
    );
  });

  it.each([
    // Codes of the app have a limit of their own, so they must not use up this one.
    ["missing", 1],
    ["wrongCode", 1],
    ["throttled", 1],
    ["unreadable", 1],
    ["wrongRecoveryCode", 0],
  ] as const)("signs nobody in when the second step is %s", async (problem, released) => {
    vi.mocked(prisma.user.upsert).mockResolvedValue({ id: "owner-1" } as never);
    vi.mocked(checkSecondStep).mockResolvedValue(problem);

    await expect(signInAs("owner@akshelf.local", "123456")).rejects.toMatchObject({
      code: SECOND_STEP_CODES[problem],
    });
    expect(startSession).not.toHaveBeenCalled();
    expect(clearAttempts).not.toHaveBeenCalled();
    expect(releaseAttempt).toHaveBeenCalledTimes(released);
  });

  it("does not say whether a code is right while the password is wrong", async () => {
    vi.mocked(verifyOwnerCredentials).mockResolvedValue(null);
    expect(await signInAs("owner@akshelf.local", "123456")).toBeNull();
    expect(checkSecondStep).not.toHaveBeenCalled();
  });

  it("refuses a password that was replaced while it was being checked", async () => {
    vi.mocked(prisma.user.upsert).mockResolvedValue({ id: "owner-1" } as never);
    vi.mocked(startSession).mockResolvedValue(null);

    expect(await signInAs("owner@akshelf.local")).toBeNull();
    // The old password was right a moment ago, but it counts as wrong now.
    expect(clearAttempts).not.toHaveBeenCalled();
    expect(releaseAttempt).not.toHaveBeenCalled();
  });

  it("compares no password after too many attempts", async () => {
    vi.mocked(claimAttempt).mockResolvedValue(null);

    await expect(signInAs("owner@akshelf.local")).rejects.toMatchObject({
      code: LOGIN_THROTTLED_CODE,
    });
    expect(verifyOwnerCredentials).not.toHaveBeenCalled();
  });

  it("does not count a network the owner has used before towards everyone's limit", async () => {
    vi.mocked(verifyOwnerCredentials).mockResolvedValue(null);
    for (const isKnown of [false, true]) {
      vi.mocked(isKnownNetwork).mockResolvedValue(isKnown);
      await signInAs("owner@akshelf.local");
      const [counters] = vi.mocked(claimAttempt).mock.lastCall!;
      expect(counters).toHaveLength(isKnown ? 1 : 2);
    }
  });

  it("compares no password when attempts cannot be counted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(claimAttempt).mockRejectedValue(new Error("Query failed"));

    await expect(signInAs("owner@akshelf.local")).rejects.toMatchObject({
      code: LOGIN_UNAVAILABLE_CODE,
    });
    expect(verifyOwnerCredentials).not.toHaveBeenCalled();
  });

  it("refuses to sign in when the session cannot be recorded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.user.upsert).mockResolvedValue({ id: "owner-1" } as never);
    vi.mocked(startSession).mockRejectedValue(new Error("Query failed"));

    await expect(signInAs("owner@akshelf.local")).rejects.toMatchObject({
      code: LOGIN_UNAVAILABLE_CODE,
    });
  });

  it("refuses to sign in when the owner cannot be read, instead of inventing one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.user.upsert).mockRejectedValue(new Error("Query failed"));

    await expect(signInAs("owner@akshelf.local")).rejects.toMatchObject({
      code: LOGIN_UNAVAILABLE_CODE,
    });
  });

  it("does not use up the owner's attempts while the stored password cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(verifyOwnerCredentials).mockRejectedValue(new PasswordLookupError("unreadable"));

    for (let i = 0; i < 10; i++) {
      await expect(signInAs("owner@akshelf.local")).rejects.toMatchObject({
        code: LOGIN_UNAVAILABLE_CODE,
      });
    }
    expect(prisma.user.upsert).not.toHaveBeenCalled();
    expect(releaseAttempt).toHaveBeenCalledTimes(10);
  });

  it("counts a wrong password and does not touch the owner record", async () => {
    vi.mocked(verifyOwnerCredentials).mockResolvedValue(null);

    expect(await signInAs("owner@akshelf.local")).toBeNull();
    expect(prisma.user.upsert).not.toHaveBeenCalled();
    expect(claimAttempt).toHaveBeenCalledTimes(1);
    expect(releaseAttempt).not.toHaveBeenCalled();
    expect(clearAttempts).not.toHaveBeenCalled();
    expect(recordRefusal).toHaveBeenCalledWith(
      { email: "owner@akshelf.local" },
      "wrong_password",
      client,
    );
    expect(refusals()).toEqual(["wrong_password"]);
  });

  it("writes in the log that the last wrong attempt blocks the visitor", async () => {
    vi.mocked(claimAttempt).mockResolvedValue({ isLast: true });
    vi.mocked(verifyOwnerCredentials).mockResolvedValueOnce(null);
    expect(await signInAs("owner@akshelf.local")).toBeNull();
    expect(refusals()).toEqual(["wrong_password", "sign_in_blocked"]);

    // Recovery codes count towards the same limit, but the others do not.
    vi.mocked(prisma.user.upsert).mockResolvedValue({ id: "owner-1" } as never);
    for (const [problem, blocks] of [
      ["wrongRecoveryCode", 1],
      ["wrongCode", 0],
      ["missing", 0],
    ] as const) {
      vi.mocked(recordRefusal).mockClear();
      vi.mocked(checkSecondStep).mockResolvedValue(problem);
      await expect(signInAs("owner@akshelf.local", "x")).rejects.toThrow();
      expect(refusals()).toHaveLength(blocks);
    }
  });
});

describe("a session on every request", () => {
  const token = { id: "owner-1", sessionId: "session-1" };
  const read = async () => {
    const checked = await callbacks.jwt({ token: { ...token } });
    return checked && callbacks.session({ session: { user: {} }, token: checked });
  };

  beforeEach(() => vi.clearAllMocks());

  it("continues while it is active", async () => {
    vi.mocked(checkSession).mockResolvedValue("active");

    expect(await read()).toEqual({ user: { id: "owner-1" }, sessionId: "session-1" });
    expect(checkSession).toHaveBeenCalledWith("session-1", "owner-1");
  });

  it("is signed out once it has ended", async () => {
    vi.mocked(checkSession).mockResolvedValue("ended");
    expect(await read()).toBeNull();
    vi.mocked(readSessionCookie).mockResolvedValue(token);
    expect(await auth()).toBeNull();
  });

  it("is not used while the database cannot be asked, and works again afterwards", async () => {
    vi.mocked(checkSession).mockResolvedValue("unverified");
    vi.mocked(readSessionCookie).mockResolvedValue({ ...token, email: "a@b.example", exp: 60 });
    await expect(auth()).rejects.toBeInstanceOf(SessionLookupError);

    vi.mocked(checkSession).mockResolvedValue("active");
    expect(await auth()).toEqual({
      user: { id: "owner-1", email: "a@b.example" },
      sessionId: "session-1",
      expires: "1970-01-01T00:01:00.000Z",
    });
    expect(checkSession).toHaveBeenLastCalledWith("session-1", "owner-1");
  });

  it("does not exist without a cookie", async () => {
    vi.mocked(readSessionCookie).mockResolvedValue(null);
    expect(await auth()).toBeNull();
    expect(checkSession).not.toHaveBeenCalled();
  });

  it("ends in the database when the owner signs out", async () => {
    await events.signOut({ token });
    expect(endSession).toHaveBeenCalledWith("session-1", client);
  });
});
