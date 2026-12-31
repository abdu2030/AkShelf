import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { describeDevice } from "@/lib/auth/device";
import { safeLogger } from "@/lib/security/sanitizer";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A cookie that is not used for this long expires. */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** How exact "last seen" is. Writing it on every request would double the work of each click. */
const LAST_SEEN_STEP_MS = 5 * 60 * 1000;

/**
 * How long an answer is reused. One click asks several times, and the browser loads about twenty
 * links of a page ahead, each with its own check. endSession() clears the answer, so ending a
 * session takes effect at once; only other server instances may take this long to notice.
 */
const REUSE_MS = 5000;

/** A failure is reused only long enough for the page that follows the proxy, so it fails once. */
const REUSE_FAILURE_MS = 1000;

/** "unverified" means that the database did not answer, so nobody knows. */
export type SessionStatus = "active" | "ended" | "unverified";

type Lookup = { reuseUntil: number; owner: Promise<string | null> };

// Kept on globalThis, because Next.js loads this file once for the proxy and once for the pages.
const shared = globalThis as unknown as { sessionLookups?: Map<string, Lookup> };
const lookups = (shared.sessionLookups ??= new Map<string, Lookup>());

/** What was checked at sign in. */
interface CheckedSignIn {
  storedHash: string | null;
  /** Whether a code was given, not only the password. */
  hasSecondStep: boolean;
}

/**
 * Records a sign-in and returns its id for the session cookie. Returns null if what was checked is
 * no longer enough, because the password was replaced or two-factor sign-in was turned on:
 * changeAndEndOthers() has already ended the other sessions then, and this one would be left over.
 */
export async function startSession(
  userId: string,
  { storedHash, hasSecondStep }: CheckedSignIn,
  userAgent: string | null,
): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    // The lock makes this wait for changeAndEndOthers(), and the other way round.
    const [user] = await tx.$queryRaw<{ passwordHash: string | null }[]>`
      SELECT password_hash AS "passwordHash" FROM users WHERE id = ${userId} FOR SHARE`;
    if (!user || user.passwordHash !== storedHash) return null;

    if (!hasSecondStep) {
      // Asked after the lock, so that the answer is from after the wait.
      const twoFactor = await tx.twoFactor.findUnique({
        where: { userId },
        select: { enabledAt: true },
      });
      if (twoFactor?.enabledAt) return null;
    }

    // Their cookies have expired, and an unknown session counts as ended.
    const expired = new Date(Date.now() - SESSION_MAX_AGE_SECONDS * 1000 - DAY_MS);
    await tx.authSession.deleteMany({ where: { userId, lastSeenAt: { lt: expired } } });

    const { id } = await tx.authSession.create({
      data: { userId, device: describeDevice(userAgent) },
      select: { id: true },
    });
    return id;
  });
}

/** The user a session belongs to, or null when it is unknown or was ended. */
async function findOwner(id: string): Promise<string | null> {
  const session = await withDbRetry(
    () =>
      prisma.authSession.findUnique({
        where: { id },
        select: { userId: true, revokedAt: true, lastSeenAt: true },
      }),
    { label: "auth:session" },
  );
  if (!session || session.revokedAt) return null;

  if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_STEP_MS) {
    await prisma.authSession
      .updateMany({ where: { id }, data: { lastSeenAt: new Date() } })
      .catch((error) => safeLogger.warn("[Auth] Could not save when a session was seen:", error));
  }
  return session.userId;
}

/** Tells whether a session cookie may still be used. */
export async function checkSession(id: unknown, userId: unknown): Promise<SessionStatus> {
  // Cookies from before version 1.2 carry no session id.
  if (typeof id !== "string" || typeof userId !== "string") return "ended";

  let lookup = lookups.get(id);
  if (!lookup || Date.now() > lookup.reuseUntil) {
    if (lookups.size >= 100) lookups.clear();
    const started: Lookup = { reuseUntil: Date.now() + REUSE_MS, owner: findOwner(id) };
    started.owner.catch((error) => {
      started.reuseUntil = Date.now() + REUSE_FAILURE_MS;
      safeLogger.error("[Auth] Could not check a session:", error);
    });
    lookups.set(id, started);
    lookup = started;
  }

  try {
    const owner = await lookup.owner;
    return owner === userId ? "active" : "ended";
  } catch {
    return "unverified";
  }
}

/** Makes a session cookie useless, also for someone who copied it. */
export async function endSession(id: unknown): Promise<void> {
  if (typeof id !== "string") return;
  await withDbRetry(
    () =>
      prisma.authSession.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    { label: "auth:end-session" },
  );
  // After the write: a lookup that started before it may still say "active".
  lookups.delete(id);
}

/**
 * Makes a change to how the user signs in, and ends every session except the given one: both or
 * neither. Returns false, and ends nothing, if the change says that it no longer applies.
 */
export async function changeAndEndOthers(
  userId: string,
  keepSessionId: string | undefined,
  change: (tx: Prisma.TransactionClient) => Promise<boolean>,
): Promise<boolean> {
  const isChanged = await prisma.$transaction(async (tx) => {
    // Makes sign-ins wait: see startSession().
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    if (!(await change(tx))) return false;

    await tx.authSession.updateMany({
      where: { userId, revokedAt: null, id: { not: keepSessionId } },
      data: { revokedAt: new Date() },
    });
    return true;
  });
  // After the write, as in endSession().
  if (isChanged) lookups.clear();
  return isChanged;
}

/**
 * Saves a new password and signs out every other device. Returns false if the password is no
 * longer the one that was checked.
 */
export async function replacePassword(change: {
  userId: string;
  storedHash: string | null;
  newHash: string;
  keepSessionId: string | undefined;
}): Promise<boolean> {
  const { userId, storedHash, newHash, keepSessionId } = change;
  return changeAndEndOthers(userId, keepSessionId, async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: userId, passwordHash: storedHash },
      data: { passwordHash: newHash },
    });
    return count === 1;
  });
}
