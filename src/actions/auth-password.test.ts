import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { changePasswordAction } from "./auth";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE } from "@/lib/auth/errors";
import { currentClient, recordRefusal } from "@/lib/auth/security-log";
import { moveSessionCookie } from "@/lib/auth/session-cookie";
import { replacePassword } from "@/lib/auth/session-store";
import { prisma } from "@/lib/db";
import { claimAttempt, clearAttempts, releaseAttempt } from "@/lib/security/login-throttle";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/auth/session-cookie", () => ({ moveSessionCookie: vi.fn() }));
vi.mock("@/lib/auth/session-store", () => ({ replacePassword: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ currentClient: vi.fn(), recordRefusal: vi.fn() }));
vi.mock("@/lib/security/login-throttle", async (original) => ({
  ...(await original<typeof import("@/lib/security/login-throttle")>()),
  claimAttempt: vi.fn(),
  clearAttempts: vi.fn(),
  releaseAttempt: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: vi.fn() } } }));

const CURRENT = "EnvPassword123!";
const NEW = "BrandNewPassword123!";
const envHash = bcrypt.hashSync(CURRENT, 4);
const client = { device: "Firefox on Windows", clientHash: "here" };

function change(typed: { current?: string; next?: string; confirm?: string } = {}) {
  const { current = CURRENT, next = NEW, confirm = next } = typed;
  const formData = new FormData();
  formData.set("currentPassword", current);
  formData.set("newPassword", next);
  formData.set("confirmPassword", confirm);
  return changePasswordAction(undefined, formData);
}

describe("changePasswordAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.OWNER_PASSWORD_HASH = envHash;
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" }, sessionId: "session-1" } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u1", passwordHash: null } as never);
    vi.mocked(replacePassword).mockResolvedValue("session-2");
    vi.mocked(claimAttempt).mockResolvedValue({ isLast: false });
    vi.mocked(currentClient).mockResolvedValue(client);
  });

  it("saves the new password and keeps only this session", async () => {
    expect(await change()).toEqual({
      success: true,
      message: "Password updated. Every other device has been signed out.",
    });

    const [saved] = vi.mocked(replacePassword).mock.calls[0];
    expect(saved).toMatchObject({
      userId: "u1",
      storedHash: null,
      sessionId: "session-1",
      client,
    });
    expect(moveSessionCookie).toHaveBeenCalledWith("session-2");
    expect(recordRefusal).not.toHaveBeenCalled();
    expect(bcrypt.compareSync(NEW, saved.newHash)).toBe(true);
    expect(clearAttempts).toHaveBeenCalledTimes(1);
  });

  it("checks the stored password, not the configured one, once there is one", async () => {
    const stored = { id: "u1", passwordHash: bcrypt.hashSync("StoredPassword123!", 4) };
    vi.mocked(prisma.user.findUnique).mockResolvedValue(stored as never);

    expect((await change()).error).toBe("Current password is not correct.");
    expect((await change({ current: "StoredPassword123!" })).success).toBe(true);
    expect(replacePassword).toHaveBeenCalledTimes(1);
  });

  it("refuses without a session", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    expect((await change()).error).toBe("You must be signed in to change your password.");
    expect(replacePassword).not.toHaveBeenCalled();
  });

  it("refuses a new password that was typed differently the second time", async () => {
    expect((await change({ confirm: "DifferentPassword123!" })).error).toBe(
      "New passwords do not match.",
    );
    expect(replacePassword).not.toHaveBeenCalled();
  });

  it("refuses a new password of which bcrypt would ignore the end", async () => {
    expect((await change({ next: "a".repeat(73) })).error).toContain("at most 72");
    // Fewer characters, but more bytes.
    expect((await change({ next: "é".repeat(37) })).error).toContain("at most 72");
    expect(replacePassword).not.toHaveBeenCalled();
    expect((await change({ next: "a".repeat(72) })).success).toBe(true);
  });

  it("refuses a wrong current password", async () => {
    expect((await change({ current: "WrongPassword123!" })).error).toBe(
      "Current password is not correct.",
    );
    expect(replacePassword).not.toHaveBeenCalled();
    expect(recordRefusal).toHaveBeenCalledWith({ id: "u1" }, "wrong_current_password", client);
  });

  it("counts wrong guesses, but not a mistake in the new password", async () => {
    await change({ confirm: "DifferentPassword123!" });
    expect(claimAttempt).not.toHaveBeenCalled();

    await change({ current: "WrongPassword123!" });
    expect(claimAttempt).toHaveBeenCalledTimes(1);
    expect(releaseAttempt).not.toHaveBeenCalled();
    expect(clearAttempts).not.toHaveBeenCalled();
  });

  it("refuses even the right password after too many wrong ones", async () => {
    vi.mocked(claimAttempt).mockResolvedValue(null);

    expect((await change()).error).toBe("Too many wrong passwords. Wait 15 minutes and try again.");
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(replacePassword).not.toHaveBeenCalled();
  });

  it("does not report success when another device changed the password first", async () => {
    vi.mocked(replacePassword).mockResolvedValue(null);
    const result = await change();
    expect(result).toEqual({ error: "Current password is not correct.", success: false });
    expect(moveSessionCookie).not.toHaveBeenCalled();
  });

  it("says that nothing changed when the database cannot be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = {
      success: false,
      error: `Your password was not changed. ${SHELF_UNAVAILABLE_MESSAGE}`,
    };

    vi.mocked(replacePassword).mockRejectedValueOnce(new Error("Query failed"));
    expect(await change()).toEqual(refused);
    // The password was right.
    expect(clearAttempts).toHaveBeenCalledTimes(1);

    vi.mocked(prisma.user.findUnique).mockRejectedValueOnce(new Error("Query failed"));
    expect(await change()).toEqual(refused);
    expect(releaseAttempt).toHaveBeenCalledTimes(1);
  });

  it("compares no password when guesses cannot be counted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(claimAttempt).mockRejectedValue(new Error("Query failed"));

    expect((await change()).success).toBe(false);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    // Nothing was counted, so nothing may be taken back.
    expect(releaseAttempt).not.toHaveBeenCalled();
  });
});
