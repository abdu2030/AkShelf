import bcrypt from "bcryptjs";
import { prisma as defaultPrisma } from "@/lib/db";
import { safeLogger } from "@/lib/security/sanitizer";

/**
 * Hash of a discarded random value. Compared against when the email is wrong, so that response
 * time does not reveal whether an email is the owner's.
 */
const TIMING_DECOY_HASH = "$2b$10$Kay6kqwlvxlhCMjttK5go.qG1JI7RAjlsX7b/e8Vyx4hIz2y.XyCy";

export interface VerifyOwnerCredentialsOptions {
  prismaClient?: {
    user: {
      findUnique: (args: {
        where: { email: string };
      }) => Promise<{ id: string; email: string; passwordHash: string | null } | null>;
    };
  };
}

/**
 * Verifies a plaintext password against a bcrypt hash.
 * Unescapes any \$ backslashes if loaded from .env without expansion,
 * and fails fast by throwing an Error if the hash is missing or empty.
 */
export async function verifyPasswordHash(
  password: string,
  hash: string | undefined | null,
): Promise<boolean> {
  if (!hash || hash.trim() === "") {
    throw new Error("Missing required environment variable: OWNER_PASSWORD_HASH");
  }

  // Normalize hash in case literal backslashes were preserved
  const normalizedHash = hash.replace(/\\([$])/g, "$1").trim();

  return bcrypt.compare(password, normalizedHash);
}

/**
 * Validates provided credentials against the single-owner configuration.
 * Checks the database password_hash first if present; falls back to OWNER_PASSWORD_HASH.
 * Fails fast if neither is configured.
 */
export async function verifyOwnerCredentials(
  email: string,
  password: string,
  options?: VerifyOwnerCredentialsOptions,
): Promise<boolean> {
  const ownerEmail = process.env.OWNER_EMAIL || "owner@akshelf.local";

  if (email.toLowerCase().trim() !== ownerEmail.toLowerCase().trim()) {
    await bcrypt.compare(password, TIMING_DECOY_HASH);
    return false;
  }

  const client = options?.prismaClient ?? defaultPrisma;

  let dbUserPasswordHash: string | null = null;
  try {
    const user = await client.user.findUnique({
      // The record is created with OWNER_EMAIL exactly as configured. Looking it up in another
      // letter case would miss a changed password and keep the old OWNER_PASSWORD_HASH valid.
      where: { email: ownerEmail },
    });
    if (
      user &&
      "passwordHash" in user &&
      typeof user.passwordHash === "string" &&
      user.passwordHash.trim() !== ""
    ) {
      dbUserPasswordHash = user.passwordHash;
    }
  } catch (error) {
    // If DB is temporarily unavailable during initial connect, fall back to env hash
    safeLogger.warn(
      "[Auth] Failed to check database password_hash, falling back to env hash:",
      error,
    );
  }

  const activeHash = dbUserPasswordHash || process.env.OWNER_PASSWORD_HASH;
  return verifyPasswordHash(password, activeHash);
}
