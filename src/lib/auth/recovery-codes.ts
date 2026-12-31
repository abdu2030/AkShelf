import { createHash, randomBytes } from "node:crypto";

/** Codes that replace the authenticator app when the phone is lost. Each one works once. */

export const RECOVERY_CODE_COUNT = 10;

/** Without I, L, O and U, which are easily mixed up with others on paper. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Ten codes like 7K2QX-M04TD-9VWHC. */
export function createRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const letters = [...randomBytes(15)].map((byte) => ALPHABET[byte % ALPHABET.length]).join("");
    return letters.match(/.{5}/g)!.join("-");
  });
}

/**
 * What the database holds instead of a code. A fast hash is enough here: a code has 75 random
 * bits, which nobody can try out, unlike a password that a person chose.
 */
export function hashRecoveryCode(userId: string, typed: string): string {
  const code = typed
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
}
