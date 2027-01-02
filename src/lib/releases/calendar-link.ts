import { createHash, randomBytes } from "node:crypto";
import { recordChange, type Client } from "@/lib/auth/security-log";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { safeLogger } from "@/lib/security/sanitizer";

/**
 * The link that shows the owner's releases in a calendar app. Such an app cannot sign in, so whoever
 * knows the link can read them, and nothing else. There is one link at a time.
 */

const HOUR_MS = 60 * 60 * 1000;

/** 256 random bits, which nobody can guess. That is why a quick hash without a salt is enough. */
const TOKEN = /^[\w-]{43}$/;
const makeToken = () => randomBytes(32).toString("base64url");
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Makes a link, and ends the one before. The secret is only known now: its hash is saved. */
export async function makeCalendarLink(userId: string, client: Client): Promise<string> {
  const token = makeToken();
  const link = { tokenHash: hashToken(token), createdAt: new Date(), lastReadAt: null };
  await prisma.$transaction(async (tx) => {
    await tx.calendarLink.upsert({
      where: { userId },
      create: { userId, ...link },
      update: link,
    });
    await recordChange(tx, userId, "calendar_link_made", client);
  });
  return token;
}

export async function removeCalendarLink(userId: string, client: Client): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.calendarLink.deleteMany({ where: { userId } });
    if (count > 0) await recordChange(tx, userId, "calendar_link_removed", client);
  });
}

export const readCalendarLink = (userId: string) =>
  withDbRetry(
    () =>
      prisma.calendarLink.findUnique({
        where: { userId },
        select: { createdAt: true, lastReadAt: true },
      }),
    { label: "readCalendarLink" },
  );

/** Whose releases a link shows, or null if it was never made or has ended. */
export async function findCalendarOwner(token: string, now = new Date()): Promise<string | null> {
  if (!TOKEN.test(token)) return null;
  const tokenHash = hashToken(token);
  const link = await withDbRetry(() => prisma.calendarLink.findUnique({ where: { tokenHash } }), {
    label: "findCalendarOwner",
  });
  if (!link) return null;

  if (!link.lastReadAt || now.getTime() - link.lastReadAt.getTime() > HOUR_MS) {
    await prisma.calendarLink
      .updateMany({ where: { tokenHash }, data: { lastReadAt: now } })
      // Only Settings shows it. The calendar app gets its answer.
      .catch((error) => safeLogger.warn("[Calendar] The last visit was not saved:", error));
  }
  return link.userId;
}
