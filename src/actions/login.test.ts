import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "next-auth";
import { loginAction } from "./auth";
import { signIn } from "@/lib/auth";
import { LOGIN_THROTTLED_CODE, LOGIN_UNAVAILABLE_CODE, SECOND_STEP_CODES } from "@/lib/auth/errors";

vi.mock("next-auth", () => ({ AuthError: class AuthError extends Error {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/auth/session-store", () => ({ replacePassword: vi.fn() }));
vi.mock("@/lib/auth/confirm-password", () => ({ confirmPassword: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ currentClient: vi.fn() }));

const login = (code?: string) => {
  const formData = new FormData();
  formData.set("email", "owner@example.com");
  formData.set("password", "a-test-password");
  formData.set("callbackUrl", "/library");
  if (code !== undefined) formData.set("code", code);
  return loginAction(undefined, formData);
};
const refuse = (code: string) =>
  vi.mocked(signIn).mockRejectedValue(Object.assign(new AuthError(), { code }));

describe("loginAction", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sends a code only if one was typed", async () => {
    const credentials = {
      email: "owner@example.com",
      password: "a-test-password",
      redirectTo: "/library",
    };
    await login();
    expect(signIn).toHaveBeenLastCalledWith("credentials", credentials);
    await login("");
    expect(signIn).toHaveBeenLastCalledWith("credentials", credentials);
    await login("123 456");
    expect(signIn).toHaveBeenLastCalledWith("credentials", { ...credentials, code: "123 456" });
  });

  it("asks for a code without calling it a mistake", async () => {
    refuse(SECOND_STEP_CODES.missing);
    expect(await login()).toEqual({ needsCode: true });
  });

  it.each([
    [SECOND_STEP_CODES.wrongCode, "type the newest one"],
    [SECOND_STEP_CODES.wrongRecoveryCode, "typing mistakes"],
    [SECOND_STEP_CODES.throttled, "or use a recovery code"],
    [SECOND_STEP_CODES.unreadable, "Use a recovery code"],
  ])("stays at the second step after %s", async (code, text) => {
    refuse(code);
    const state = await login("123456");
    expect(state.needsCode).toBe(true);
    expect(state.error).toContain(text);
  });

  it.each([
    [LOGIN_THROTTLED_CODE, "Too many sign in attempts"],
    [LOGIN_UNAVAILABLE_CODE, "cannot be reached"],
    ["credentials", "email or password is not right"],
  ])("goes back to the first step after %s", async (code, text) => {
    refuse(code);
    const state = await login("123456");
    expect(state.needsCode).toBeUndefined();
    expect(state.error).toContain(text);
  });
});
