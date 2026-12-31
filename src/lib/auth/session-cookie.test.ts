import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { moveSessionCookie, readSessionCookie } from "./session-cookie";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>(), set: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: jar.set,
  }),
}));
vi.mock("@/lib/auth/session-store", () => ({ SESSION_MAX_AGE_SECONDS: 60 }));

const NAME = "authjs.session-token";
const SECRET = "a-secret-for-tests";
const token = { id: "owner", sessionId: "old", email: "owner@example.com" };
const sealed = (changes: { secret?: string; salt?: string; maxAge?: number } = {}) =>
  encode({ token, secret: SECRET, salt: NAME, maxAge: 60, ...changes });

describe("session cookie", () => {
  beforeEach(() => {
    jar.cookies.clear();
    jar.set.mockReset().mockImplementation((name, value) => jar.cookies.set(name, value));
    vi.stubEnv("AUTH_SECRET", SECRET);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("opens a cookie of this server", async () => {
    expect(await readSessionCookie()).toBeNull();
    jar.cookies.set(NAME, await sealed());
    expect(await readSessionCookie()).toMatchObject(token);
  });

  it("refuses cookies that were forged, changed, cut off or have expired", async () => {
    const real = await sealed();
    const parts = real.split(".");
    for (const value of [
      await sealed({ secret: "a-guess" }),
      // Meant for a cookie with another purpose.
      await sealed({ salt: "authjs.csrf-token" }),
      await sealed({ maxAge: -60 }),
      [...parts.slice(0, 4), "A".repeat(parts[4].length)].join("."),
      parts.slice(0, 4).join("."),
      Buffer.from(JSON.stringify(token)).toString("base64url"),
      "",
    ]) {
      jar.cookies.set(NAME, value);
      expect(await readSessionCookie()).toBeNull();
    }
  });

  it("moves this browser to another session, and changes nothing else", async () => {
    jar.cookies.set(NAME, await sealed());
    await moveSessionCookie("new");

    expect(await readSessionCookie()).toMatchObject({ ...token, sessionId: "new" });
    expect(jar.set.mock.calls[0][2]).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 60,
    });
  });

  it("keeps the cookie to encrypted connections when it was", async () => {
    const name = `__Secure-${NAME}`;
    jar.cookies.set(name, await sealed({ salt: name }));
    await moveSessionCookie("new");
    expect(jar.set.mock.calls[0]).toMatchObject([name, expect.any(String), { secure: true }]);
  });

  it("signs nobody in who has no cookie", async () => {
    await moveSessionCookie("new");
    expect(jar.set).not.toHaveBeenCalled();
  });
});
