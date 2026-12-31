import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "next/cache";
import {
  connectTwoFactorAction,
  removeTwoFactorAction,
  renewRecoveryCodesAction,
  startTwoFactorAction,
  turnOnTwoFactorAction,
} from "./two-factor";
import { auth } from "@/lib/auth";
import { confirmPassword } from "@/lib/auth/confirm-password";
import { currentClient } from "@/lib/auth/security-log";
import { moveSessionCookie } from "@/lib/auth/session-cookie";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import {
  acceptCode,
  removeApp,
  replaceRecoveryCodes,
  startSetup,
  turnOn,
  UnreadableSecretError,
} from "@/lib/auth/two-factor";
import { hasEncryptionKey } from "@/lib/security/encryption";
import { claimAttempt, clearAttempts, releaseAttempt } from "@/lib/security/login-throttle";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/auth/confirm-password", () => ({ confirmPassword: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ currentClient: vi.fn() }));
vi.mock("@/lib/auth/session-cookie", () => ({ moveSessionCookie: vi.fn() }));
vi.mock("@/lib/auth/two-factor", () => ({
  acceptCode: vi.fn(),
  removeApp: vi.fn(),
  replaceRecoveryCodes: vi.fn(),
  startSetup: vi.fn(),
  turnOn: vi.fn(),
  UnreadableSecretError: class UnreadableSecretError extends Error {},
}));
vi.mock("@/lib/security/encryption", () => ({ hasEncryptionKey: vi.fn() }));
vi.mock("@/lib/security/login-throttle", async (original) => ({
  ...(await original<typeof import("@/lib/security/login-throttle")>()),
  claimAttempt: vi.fn(),
  clearAttempts: vi.fn(),
  releaseAttempt: vi.fn(),
}));

const client = { device: "Firefox on Windows", clientHash: "here" };
const setup = { secret: "ABC", link: "otpauth://totp/x", qr: { size: 1, path: "" } };
const form = (fields: Record<string, string>) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) formData.set(name, value);
  return formData;
};
const start = () => startTwoFactorAction({}, form({ password: "right" }));
const connect = (code = "123456") => connectTwoFactorAction({}, form({ code }));
const renew = () => renewRecoveryCodesAction({}, form({ password: "right" }));
const remove = () => removeTwoFactorAction({}, form({ password: "right" }));

describe("two-factor actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const user = { id: "u1", email: "owner@example.com" };
    vi.mocked(auth).mockResolvedValue({ user, sessionId: "session-1" } as never);
    vi.mocked(confirmPassword).mockResolvedValue({ storedHash: null });
    vi.mocked(hasEncryptionKey).mockReturnValue(true);
    vi.mocked(claimAttempt).mockResolvedValue({ isLast: false });
    vi.mocked(currentClient).mockResolvedValue(client);
    vi.mocked(startSetup).mockResolvedValue(setup);
    vi.mocked(acceptCode).mockResolvedValue(true);
    vi.mocked(replaceRecoveryCodes).mockResolvedValue(["A", "B"]);
    vi.mocked(turnOn).mockResolvedValue("session-2");
  });

  it("shows the secret after the right password only", async () => {
    expect(await start()).toEqual({ setup });
    expect(startSetup).toHaveBeenCalledWith("u1", "owner@example.com");

    vi.mocked(startSetup).mockClear();
    vi.mocked(confirmPassword).mockResolvedValue({ error: "Wrong" });
    expect(await start()).toEqual({ error: "Wrong" });
    expect(startSetup).not.toHaveBeenCalled();
  });

  it("does not start without a key, or while an app is connected", async () => {
    vi.mocked(startSetup).mockResolvedValue(null);
    expect((await start()).error).toContain("connected already");

    vi.mocked(hasEncryptionKey).mockReturnValue(false);
    expect((await start()).error).toContain("ENCRYPTION_KEY");
    expect(startSetup).toHaveBeenCalledTimes(1);
  });

  it("answers a right code, which may be typed with a space, with recovery codes", async () => {
    expect(await connect("123 456")).toEqual({ recoveryCodes: ["A", "B"] });
    expect(replaceRecoveryCodes).toHaveBeenCalledWith("u1", { isOn: false }, client);
    expect(acceptCode).toHaveBeenCalledWith("u1", "123456");
    expect(clearAttempts).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("limits wrong codes, but not typing mistakes", async () => {
    expect((await connect("12345")).error).toContain("6 digits");
    expect(claimAttempt).not.toHaveBeenCalled();

    vi.mocked(acceptCode).mockResolvedValue(false);
    expect((await connect()).error).toContain("did not work");
    expect(clearAttempts).not.toHaveBeenCalled();
    expect(releaseAttempt).not.toHaveBeenCalled();

    vi.mocked(claimAttempt).mockResolvedValue(null);
    expect((await connect()).error).toContain("Too many wrong codes");
    expect(acceptCode).toHaveBeenCalledTimes(1);
    expect(replaceRecoveryCodes).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("turns it on and keeps this session", async () => {
    expect(await turnOnTwoFactorAction()).toEqual({ isDone: true });
    expect(turnOn).toHaveBeenCalledWith("u1", "session-1", client);
    expect(moveSessionCookie).toHaveBeenCalledWith("session-2");

    vi.mocked(turnOn).mockResolvedValue(null);
    expect((await turnOnTwoFactorAction()).error).toContain("Reload this page");
    expect(moveSessionCookie).toHaveBeenCalledTimes(1);
  });

  it("makes new recovery codes after the right password only", async () => {
    vi.mocked(confirmPassword).mockResolvedValueOnce({ error: "Wrong" });
    expect(await renew()).toEqual({ error: "Wrong" });
    expect(replaceRecoveryCodes).not.toHaveBeenCalled();

    expect(await renew()).toEqual({ recoveryCodes: ["A", "B"] });
    expect(replaceRecoveryCodes).toHaveBeenCalledWith("u1", { isOn: true }, client);
  });

  it("says so when the key of the server no longer fits", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(acceptCode).mockRejectedValue(new UnreadableSecretError());
    expect((await connect()).error).toContain("no longer read the key");
  });

  it("removes the app after the right password only", async () => {
    vi.mocked(confirmPassword).mockResolvedValueOnce({ error: "Wrong" });
    expect(await remove()).toEqual({ error: "Wrong" });
    expect(removeApp).not.toHaveBeenCalled();

    expect(await remove()).toEqual({ isDone: true });
    expect(removeApp).toHaveBeenCalledWith("u1", client);
  });

  it("refuses without a session", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    for (const action of [start, connect, turnOnTwoFactorAction, renew, remove]) {
      expect(await action()).toEqual({ error: SIGNED_OUT_MESSAGE });
    }
    expect(confirmPassword).not.toHaveBeenCalled();
    expect(acceptCode).not.toHaveBeenCalled();
    expect(turnOn).not.toHaveBeenCalled();
  });

  it("says that nothing changed when the database is away, and counts no wrong code", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = `Nothing was changed. ${SHELF_UNAVAILABLE_MESSAGE}`;
    vi.mocked(startSetup).mockRejectedValue(new Error("Query failed"));
    vi.mocked(acceptCode).mockRejectedValue(new Error("Query failed"));
    vi.mocked(removeApp).mockRejectedValue(new Error("Query failed"));

    for (const action of [start, connect, remove]) expect(await action()).toEqual({ error });
    expect(releaseAttempt).toHaveBeenCalledTimes(1);
  });
});
