import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { headers } from "next/headers";
import { describeDevice } from "@/lib/auth/device";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { getClientAddress, hashClient } from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";

/**
 * What happened to the account: every sign-in, every change to its protection, and every attempt
 * that was refused.
 */

/** Written together with the change itself: both or neither. */
export type ChangeType =
  | "signed_in"
  | "signed_in_with_code"
  | "signed_in_with_recovery_code"
  | "signed_out"
  | "device_signed_out"
  | "other_devices_signed_out"
  | "password_changed"
  | "app_connected"
  | "app_removed"
  | "recovery_codes_renewed"
  | "two_factor_on"
  | "two_factor_off"
  | "calendar_link_made"
  | "calendar_link_removed";

export type RefusalType =
  | "wrong_password"
  /** The password was right, but no code followed. */
  | "code_missing"
  | "wrong_code"
  | "wrong_recovery_code"
  | "sign_in_blocked"
  | "codes_blocked"
  | "wrong_current_password";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Changes are kept this long. */
const KEPT_DAYS = 365;

/**
 * This many refusals are kept of each type. Anyone can cause them, so they must not fill the
 * database, and many of one type must not push out the others.
 */
const KEPT_REFUSALS = 100;

/** How long a right password waits for its code. */
const CODE_WAIT_MS = 15 * 60 * 1000;

/** Refusals of one kind that are this close together are shown as one. */
const SAME_BURST_MS = 60 * 60 * 1000;

/** Who did something. Neither the address nor the full browser name is stored. */
export interface Client {
  device: string | null;
  clientHash: string | null;
}

export function describeClient(requestHeaders: Pick<Headers, "get">): Client {
  const address = getClientAddress(requestHeaders);
  return {
    device: describeDevice(requestHeaders.get("user-agent")),
    clientHash: address === "unknown" ? null : hashClient(`log:${address}`),
  };
}

/** Whoever sent the current request. */
export const currentClient = async () => describeClient(await headers());

/** Call it in the transaction of the change. */
export async function recordChange(
  tx: Prisma.TransactionClient,
  userId: string,
  type: ChangeType,
  client: Client,
): Promise<void> {
  await tx.securityEvent.create({ data: { userId, type, ...client } });
}

export async function forgetOldEvents(tx: Prisma.TransactionClient, userId: string) {
  const oldest = new Date(Date.now() - KEPT_DAYS * DAY_MS);
  await tx.securityEvent.deleteMany({ where: { userId, occurredAt: { lt: oldest } } });
}

/** Tells whether the owner has signed in from this network before. */
export async function isKnownNetwork(email: string, { clientHash }: Client): Promise<boolean> {
  if (!clientHash) return false;
  const signIn = await prisma.securityEvent.findFirst({
    where: { user: { email }, clientHash, type: { startsWith: "signed_in" } },
    select: { id: true },
  });
  return signIn !== null;
}

/** Never throws, because the visitor is refused whether or not it can be written down. */
export async function recordRefusal(
  owner: { id: string } | { email: string },
  type: RefusalType,
  client: Client,
): Promise<void> {
  try {
    const userId =
      "id" in owner
        ? owner.id
        : (await prisma.user.findUnique({ where: owner, select: { id: true } }))?.id;
    if (!userId) return;

    await prisma.securityEvent.createMany({
      data: {
        // Nothing limits how often someone with the password leaves out the code. The same id for
        // 15 minutes makes the database keep only the first of them.
        ...(type === "code_missing" && { id: idForNow(userId, type, client) }),
        userId,
        type,
        ...client,
      },
      skipDuplicates: true,
    });

    const surplus = await prisma.securityEvent.findFirst({
      where: { userId, type },
      orderBy: { occurredAt: "desc" },
      skip: KEPT_REFUSALS,
      select: { occurredAt: true },
    });
    if (surplus) {
      await prisma.securityEvent.deleteMany({
        where: { userId, type, occurredAt: { lte: surplus.occurredAt } },
      });
    }
  } catch (error) {
    safeLogger.error(`[Auth] Could not write "${type}" in the security log:`, error);
  }
}

function idForNow(userId: string, type: RefusalType, { device, clientHash }: Client): string {
  const period = Math.floor(Date.now() / CODE_WAIT_MS);
  return createHash("sha256")
    .update(JSON.stringify([userId, type, device, clientHash, period]))
    .digest("hex");
}

interface StoredEvent extends Client {
  id: string;
  type: string;
  occurredAt: Date;
}

export interface LogEntry {
  id: string;
  type: string;
  device: string | null;
  occurredAt: Date;
  /** How often it happened in a row, at most an hour apart. */
  count: number;
  /** Whether it came from the address that is asking now. */
  isFromHere: boolean;
}

const REFUSALS_IN_A_ROW = new Set<string>([
  "wrong_password",
  "wrong_code",
  "wrong_recovery_code",
  "wrong_current_password",
] satisfies RefusalType[]);

/** Turns events, newest first, into what the owner reads. */
export function toLogEntries(events: StoredEvent[], here: string | null): LogEntry[] {
  // The code follows in a second request, so a normal sign-in starts with a missing one.
  const wasFinished = (missing: StoredEvent) =>
    events.some(
      ({ type, device, clientHash, occurredAt }) =>
        (type === "signed_in_with_code" || type === "signed_in_with_recovery_code") &&
        device === missing.device &&
        clientHash === missing.clientHash &&
        occurredAt >= missing.occurredAt &&
        occurredAt.getTime() - missing.occurredAt.getTime() <= CODE_WAIT_MS,
    );

  const entries: LogEntry[] = [];
  let earliest = 0;
  for (const event of events) {
    if (event.type === "code_missing" && wasFinished(event)) continue;

    const { id, type, device, occurredAt } = event;
    const isFromHere = here !== null && event.clientHash === here;
    const last = entries.at(-1);
    const isRepeated =
      REFUSALS_IN_A_ROW.has(type) &&
      last?.type === type &&
      last.device === device &&
      last.isFromHere === isFromHere &&
      earliest - occurredAt.getTime() <= SAME_BURST_MS;

    if (isRepeated) last.count++;
    else entries.push({ id, type, device, occurredAt, count: 1, isFromHere });
    earliest = occurredAt.getTime();
  }
  return entries;
}

/** The newest events, and whether there are more. */
export async function readSecurityLog(userId: string, limit: number, { clientHash }: Client) {
  const events = await withDbRetry(
    () =>
      prisma.securityEvent.findMany({
        where: { userId },
        // Two in the same millisecond keep their order, because the ids of one server count up.
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: limit + 1,
      }),
    { label: "security-log:read" },
  );
  return {
    entries: toLogEntries(events.slice(0, limit), clientHash),
    hasMore: events.length > limit,
  };
}
