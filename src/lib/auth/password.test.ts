import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import bcrypt from "bcryptjs";
import {
  verifyPasswordHash,
  verifyOwnerCredentials,
  type VerifyOwnerCredentialsOptions,
} from "./password";
import { PasswordLookupError } from "./errors";

describe("Password verification", () => {
  const originalEnv = process.env;
  const testPassword = "secretPassword42";
  const testHash = bcrypt.hashSync(testPassword, 10);

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("verifyPasswordHash", () => {
    it("returns true for matching password and hash", async () => {
      const result = await verifyPasswordHash(testPassword, testHash);
      expect(result).toBe(true);
    });

    it("returns false for incorrect password", async () => {
      const result = await verifyPasswordHash("wrongPassword", testHash);
      expect(result).toBe(false);
    });

    it("fails fast by throwing if hash is undefined or empty", async () => {
      await expect(verifyPasswordHash(testPassword, undefined)).rejects.toThrow(
        "Missing required environment variable: OWNER_PASSWORD_HASH",
      );
      await expect(verifyPasswordHash(testPassword, "")).rejects.toThrow(
        "Missing required environment variable: OWNER_PASSWORD_HASH",
      );
    });
  });

  describe("verifyOwnerCredentials", () => {
    // No password stored yet, so OWNER_PASSWORD_HASH decides.
    const options = { prismaClient: { user: { findUnique: vi.fn(async () => null) } } };

    it("accepts the valid owner email and password", async () => {
      process.env.OWNER_EMAIL = "owner@test.com";
      process.env.OWNER_PASSWORD_HASH = testHash;

      const result = await verifyOwnerCredentials("owner@test.com", testPassword, options);
      expect(result).toEqual({ storedHash: null });
    });

    it("is case-insensitive for email", async () => {
      process.env.OWNER_EMAIL = "Owner@Test.com";
      process.env.OWNER_PASSWORD_HASH = testHash;

      const result = await verifyOwnerCredentials("OWNER@TEST.COM", testPassword, options);
      expect(result).toEqual({ storedHash: null });
    });

    it("refuses a wrong email", async () => {
      process.env.OWNER_EMAIL = "owner@test.com";
      process.env.OWNER_PASSWORD_HASH = testHash;

      const result = await verifyOwnerCredentials("stranger@test.com", testPassword, options);
      expect(result).toBeNull();
    });

    it("fails fast if OWNER_PASSWORD_HASH is unset", async () => {
      process.env.OWNER_EMAIL = "owner@test.com";
      delete process.env.OWNER_PASSWORD_HASH;

      await expect(verifyOwnerCredentials("owner@test.com", testPassword, options)).rejects.toThrow(
        "Missing required environment variable: OWNER_PASSWORD_HASH",
      );
    });
  });

  describe("verifyOwnerCredentials with database support", () => {
    it("uses database passwordHash when present", async () => {
      process.env.OWNER_EMAIL = "owner@test.com";
      const dbPassword = "dbSecretPassword123";
      const dbHash = bcrypt.hashSync(dbPassword, 10);
      const mockPrisma = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: "u1",
            email: "owner@test.com",
            passwordHash: dbHash,
          }),
        },
      };

      const valid = await verifyOwnerCredentials("owner@test.com", dbPassword, {
        prismaClient: mockPrisma as unknown as VerifyOwnerCredentialsOptions["prismaClient"],
      });
      expect(valid).not.toBeNull();

      const invalid = await verifyOwnerCredentials("owner@test.com", "wrongDbPassword", {
        prismaClient: mockPrisma as unknown as VerifyOwnerCredentialsOptions["prismaClient"],
      });
      expect(invalid).toBeNull();
    });

    it("honors a changed password when OWNER_EMAIL contains capital letters", async () => {
      process.env.OWNER_EMAIL = "Owner@Test.com";
      process.env.OWNER_PASSWORD_HASH = testHash;
      const dbHash = bcrypt.hashSync("changedPassword123", 10);
      // PostgreSQL compares text case-sensitively, and the record keeps the configured casing.
      const mockPrisma = {
        user: {
          findUnique: vi.fn(async ({ where }: { where: { email: string } }) =>
            where.email === "Owner@Test.com"
              ? { id: "u1", email: "Owner@Test.com", passwordHash: dbHash }
              : null,
          ),
        },
      };

      expect(
        await verifyOwnerCredentials("owner@test.com", testPassword, { prismaClient: mockPrisma }),
      ).toBeNull();
      expect(
        await verifyOwnerCredentials("owner@test.com", "changedPassword123", {
          prismaClient: mockPrisma,
        }),
      ).toEqual({ storedHash: dbHash });
    });

    it("accepts no password at all when the stored one cannot be read", async () => {
      process.env.OWNER_EMAIL = "owner@test.com";
      process.env.OWNER_PASSWORD_HASH = testHash;
      const prismaClient = {
        user: { findUnique: vi.fn().mockRejectedValue(new Error("Query failed")) },
      };

      // testPassword is the old one, still in OWNER_PASSWORD_HASH after a change in the app.
      for (const email of ["owner@test.com", "stranger@test.com"]) {
        await expect(
          verifyOwnerCredentials(email, testPassword, { prismaClient }),
        ).rejects.toBeInstanceOf(PasswordLookupError);
      }
    });

    it("tries again when the connection drops for a moment", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      process.env.OWNER_EMAIL = "owner@test.com";
      process.env.OWNER_PASSWORD_HASH = testHash;
      const stored = {
        id: "u1",
        email: "owner@test.com",
        passwordHash: bcrypt.hashSync("changedPassword123", 4),
      };
      const findUnique = vi
        .fn()
        .mockRejectedValueOnce(new Error("Connection terminated unexpectedly"))
        .mockResolvedValue(stored);

      expect(
        await verifyOwnerCredentials("owner@test.com", testPassword, {
          prismaClient: { user: { findUnique } },
        }),
      ).toBeNull();
      expect(findUnique).toHaveBeenCalledTimes(2);
    });

    it("falls back to process.env.OWNER_PASSWORD_HASH when database passwordHash is null", async () => {
      process.env.OWNER_EMAIL = "owner@test.com";
      process.env.OWNER_PASSWORD_HASH = testHash;
      const mockPrisma = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: "u1",
            email: "owner@test.com",
            passwordHash: null,
          }),
        },
      };

      const valid = await verifyOwnerCredentials("owner@test.com", testPassword, {
        prismaClient: mockPrisma as unknown as VerifyOwnerCredentialsOptions["prismaClient"],
      });
      expect(valid).not.toBeNull();
    });
  });
});
