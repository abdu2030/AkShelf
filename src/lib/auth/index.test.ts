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
import { checkSession, endSession, startSession } from "@/lib/auth/session-store";
import { checkSecondStep } from "@/lib/auth/two-factor";
import { claimAttempt, clearAttempts, releaseAttempt } from "@/lib/security/login-throttle";

type Authorize = (credentials: unknown, request: Request) => Promise<unknown>;
type Callback = (message: Record<string, unknown>) => Promise<unknown>;
const captured = vi.hoisted(() => ({
  authorize: undefined as unknown,
  config: undefined as unknown,
  readCookie: vi.fn(),
}));

vi.mock("next-auth", () => ({
  default: (config: unknown) => {
    captured.config = config;
    return { handlers: {}, auth: captured.readCookie, signIn: vi.fn(), signOut: vi.fn() };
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
vi.mock("@/lib/auth/two-factor", () => ({ checkSecondStep: vi.fn() }));
vi.mock("@/lib/auth/session-store", () => ({
  checkSession: vi.fn(),
  endSession: vi.fn(),
  startSession: vi.fn(),
  SESSION_MAX_AGE_SECONDS: 60,
}));

import { auth } from "./index";

const { callbacks, events } = captured.config as Record<string, Record<string, Callback>>;

const signInAs = (email: string, code?: string) =>
  (captured.authorize as Authorize)(
    { email, password: "a-test-password", code },
    new Request("http://localhost:3000/login", { headers: { "user-agent": "Firefox/146.0" } }),
  );

describe("owner sign in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(claimAttempt).mockResolvedValue(true);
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
      { storedHash: "hash-1", hasSecondStep: false },
      "Firefox/146.0",
    );
    expect(clearAttempts).toHaveBeenCalledTimes(1);

    expect(await callbacks.jwt({ token: {}, user })).toEqual({
      id: "owner-1",
      sessionId: "session-1",
    });
  });

  it("passes on the code, and that it was right", async () => {
    vi.mocked(prisma.user.upsert).mockResolvedValue({ id: "owner-1" } as never);
    vi.mocked(checkSecondStep).mockResolvedValue("passed");
    vi.mocked(startSession).mockResolvedValue("session-1");

    expect(await signInAs("owner@akshelf.local", "123456")).toMatchObject({ id: "owner-1" });
    expect(checkSecondStep).toHaveBeenCalledWith("owner-1", "123456");
    expect(startSession).toHaveBeenCalledWith(
      "owner-1",
      { storedHash: "hash-1", hasSecondStep: true },
      "Firefox/146.0",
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
    vi.mocked(claimAttempt).mockResolvedValue(false);

    await expect(signInAs("owner@akshelf.local")).rejects.toMatchObject({
      code: LOGIN_THROTTLED_CODE,
    });
    expect(verifyOwnerCredentials).not.toHaveBeenCalled();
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
  });

  it("is not used while the database cannot be asked, and works again afterwards", async () => {
    vi.mocked(checkSession).mockResolvedValue("unverified");
    captured.readCookie.mockImplementation(read);
    await expect(auth()).rejects.toBeInstanceOf(SessionLookupError);

    vi.mocked(checkSession).mockResolvedValue("active");
    expect(await auth()).toEqual({ user: { id: "owner-1" }, sessionId: "session-1" });
  });

  it("ends in the database when the owner signs out", async () => {
    await events.signOut({ token });
    expect(endSession).toHaveBeenCalledWith("session-1");
  });
});
