import bcrypt from "bcryptjs";
import { prisma as defaultPrisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { PasswordLookupError } from "@/lib/auth/errors";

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

export interface VerifiedPassword {
  /** What the database held at that moment. startSession() refuses if it has changed since. */
  storedHash: string | null;
}

/**
 * Validates provided credentials against the single-owner configuration. Returns null if they are
 * wrong.
 * The password stored in the database wins; OWNER_PASSWORD_HASH counts only when none is stored.
 *
 * Throws PasswordLookupError when the database cannot answer. Using OWNER_PASSWORD_HASH then would
 * accept a password that has since been changed, and refuse the current one.
 */
export async function verifyOwnerCredentials(
  email: string,
  password: string,
  options?: VerifyOwnerCredentialsOptions,
): Promise<VerifiedPassword | null> {
  const ownerEmail = process.env.OWNER_EMAIL || "owner@akshelf.local";
  const client = options?.prismaClient ?? defaultPrisma;

  // Read before looking at the email, so that neither the response time nor an outage reveals
  // whether an email is the owner's.
  let storedHash: string | null;
  try {
    const user = await withDbRetry(
      () =>
        client.user.findUnique({
          // The record is created with OWNER_EMAIL exactly as configured. Looking it up in another
          // letter case would miss a changed password and keep the old OWNER_PASSWORD_HASH valid.
          where: { email: ownerEmail },
        }),
      { label: "authorize:password" },
    );
    storedHash = user?.passwordHash ?? null;
  } catch (error) {
    throw new PasswordLookupError("The stored password could not be read", { cause: error });
  }

  if (email.toLowerCase().trim() !== ownerEmail.toLowerCase().trim()) {
    await bcrypt.compare(password, TIMING_DECOY_HASH);
    return null;
  }

  const isValid = await verifyPasswordHash(
    password,
    storedHash?.trim() || process.env.OWNER_PASSWORD_HASH,
  );
  return isValid ? { storedHash } : null;
}
