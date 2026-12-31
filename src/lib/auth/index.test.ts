import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { verifyOwnerCredentials } from "@/lib/auth/password";
import { LOGIN_UNAVAILABLE_CODE, PasswordLookupError } from "@/lib/auth/errors";

type Authorize = (credentials: unknown, request: Request) => Promise<unknown>;
const captured = vi.hoisted(() => ({ authorize: undefined as unknown }));

vi.mock("next-auth", () => ({
  default: () => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }),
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

import "./index";

const signInAs = (email: string) =>
  (captured.authorize as Authorize)(
    { email, password: "a-test-password" },
    new Request("http://localhost:3000/login"),
  );

describe("owner sign in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyOwnerCredentials).mockResolvedValue(true);
  });

  it("signs in as the stored owner", async () => {
    const owner = { id: "owner-1", email: "owner@akshelf.local" };
    vi.mocked(prisma.user.upsert).mockResolvedValue(owner as never);

    expect(await signInAs(owner.email)).toBe(owner);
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
  });

  it("does not touch the owner record when the password is wrong", async () => {
    vi.mocked(verifyOwnerCredentials).mockResolvedValue(false);

    expect(await signInAs("owner@akshelf.local")).toBeNull();
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });
});
