import { prisma } from "@/lib/db";
import { verifyPasswordHash } from "@/lib/auth/password";
import { recordRefusal, type Client } from "@/lib/auth/security-log";
import {
  claimAttempt,
  clearAttempts,
  passwordGuessCounters,
  releaseAttempt,
} from "@/lib/security/login-throttle";

export const WRONG_PASSWORD_MESSAGE = "Current password is not correct.";

/** Either what the database held as password, or why the password was refused. */
type Confirmation = { storedHash: string | null; error?: undefined } | { error: string };

/**
 * Checks the password again before a change that could lock the owner out, because someone else may
 * be at a device that is signed in. Wrong guesses are limited.
 *
 * Throws when the database cannot answer. Such an attempt is not counted.
 */
export async function confirmPassword(
  session: { userId: string; sessionId: string | undefined; client: Client },
  password: string,
): Promise<Confirmation> {
  const counters = passwordGuessCounters(session.sessionId ?? session.userId);
  if (!(await claimAttempt(counters))) {
    return { error: "Too many wrong passwords. Wait 15 minutes and try again." };
  }

  let storedHash: string | null;
  let isRight: boolean;
  try {
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    storedHash = user?.passwordHash ?? null;
    isRight = await verifyPasswordHash(
      password,
      storedHash?.trim() || process.env.OWNER_PASSWORD_HASH,
    );
  } catch (error) {
    await releaseAttempt(counters);
    throw error;
  }
  if (!isRight) {
    await recordRefusal({ id: session.userId }, "wrong_current_password", session.client);
    return { error: WRONG_PASSWORD_MESSAGE };
  }

  await clearAttempts(counters);
  return { storedHash };
}
