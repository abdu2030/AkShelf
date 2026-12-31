import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { changePasswordAction } from "./auth";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE } from "@/lib/auth/errors";
import { replacePassword } from "@/lib/auth/session-store";
import { prisma } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/auth/session-store", () => ({ replacePassword: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: vi.fn() } } }));

const CURRENT = "EnvPassword123!";
const NEW = "BrandNewPassword123!";
const envHash = bcrypt.hashSync(CURRENT, 4);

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
    vi.mocked(replacePassword).mockResolvedValue(true);
  });

  it("saves the new password and keeps only this session", async () => {
    expect(await change()).toEqual({
      success: true,
      message: "Password updated. Every other device has been signed out.",
    });

    const [saved] = vi.mocked(replacePassword).mock.calls[0];
    expect(saved).toMatchObject({ userId: "u1", storedHash: null, keepSessionId: "session-1" });
    expect(bcrypt.compareSync(NEW, saved.newHash)).toBe(true);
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

  it("refuses a wrong current password", async () => {
    expect((await change({ current: "WrongPassword123!" })).error).toBe(
      "Current password is not correct.",
    );
    expect(replacePassword).not.toHaveBeenCalled();
  });

  it("does not report success when another device changed the password first", async () => {
    vi.mocked(replacePassword).mockResolvedValue(false);
    const result = await change();
    expect(result).toEqual({ error: "Current password is not correct.", success: false });
  });

  it("says that nothing changed when the database cannot be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(replacePassword).mockRejectedValue(new Error("Query failed"));

    const result = await change();
    expect(result.success).toBe(false);
    expect(result.error).toBe(`Your password was not changed. ${SHELF_UNAVAILABLE_MESSAGE}`);
  });
});
