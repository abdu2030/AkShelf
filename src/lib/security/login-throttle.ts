import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { safeLogger } from "@/lib/security/sanitizer";

/**
 * Slows down password guessing on the single owner account.
 *
 * The counters are rows in login_attempts, so all server instances share them and a restart does
 * not clear them. A slowdown does not replace a strong password.
 */

const WINDOW_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Marks the counters that run for a day instead of 15 minutes. */
const DAY_PREFIX = "day:";

const windowOf = (key: string) => (key.startsWith(DAY_PREFIX) ? DAY_MS : WINDOW_MS);

interface Counter {
  key: string;
  limit: number;
  /**
   * Whether every failure restarts the time. If so, no 15 minutes ever hold more failures than the
   * limit. If not, the count ends 15 minutes, or a day, after the first failure.
   */
  restarts: boolean;
}

/** The counter of the visitor comes first. */
type Counters = [own: Counter, ...shared: Counter[]];

/** Keyed, because the few billion possible addresses are quickly tried against a plain hash. */
export function hashClient(client: string): string {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "")
    .update(client)
    .digest("hex");
}

/**
 * Failures are counted per address and across all addresses, because an attacker can rotate
 * addresses (or forge X-Forwarded-For on a host that does not overwrite it). The overall limit is
 * much higher so that one noisy visitor does not lock the owner out. It does not restart, or the
 * odd bot would add up over days.
 *
 * The overall limit does not apply to a network from which the owner has signed in before.
 * Otherwise anyone with twenty addresses could keep the owner out.
 */
export const signInCounters = (address: string, { isKnown = false } = {}): Counters => [
  { key: hashClient(`sign-in:${address}`), limit: 5, restarts: true },
  ...(isKnown ? [] : [{ key: "all-sign-ins", limit: 100, restarts: false }]),
];

/**
 * Guesses at the current password in Settings, by someone at a device that is signed in. Counted
 * per session, so that they cannot stop the owner from changing the password on another device.
 */
export const passwordGuessCounters = (sessionId: string): Counters => [
  { key: hashClient(`password-change:${sessionId}`), limit: 5, restarts: true },
];

/**
 * Wrong codes from an authenticator app at sign in, by someone who knows the password. Counted per
 * owner, whatever the address: six digits are guessed sooner or later without a strict limit. With
 * five in 15 minutes alone, trying all the time finds one within a year in 4 of 10 cases. With 20 a
 * day it is 1 of 50.
 */
export const signInCodeCounters = (userId: string): Counters => {
  const key = hashClient(`sign-in-code:${userId}`);
  return [
    { key, limit: 5, restarts: true },
    { key: DAY_PREFIX + key, limit: 20, restarts: false },
  ];
};

/** Wrong codes from an authenticator app in Settings. */
export const codeGuessCounters = (sessionId: string): Counters => [
  { key: hashClient(`two-factor-code:${sessionId}`), limit: 5, restarts: true },
];

export interface Claim {
  /** If this attempt fails, the next one is refused. */
  isLast: boolean;
}

/**
 * Counts an attempt as failed, until clearAttempts() or releaseAttempt() says otherwise. Returns
 * null, and counts nothing, when there were too many. Call it before the slow password
 * comparison, so a burst of parallel requests cannot all pass first.
 */
export async function claimAttempt(counters: Counters): Promise<Claim | null> {
  const now = new Date();
  const ago = (ms: number) => new Date(now.getTime() - ms);

  const stored = await withDbRetry(
    () =>
      prisma.loginAttempt.findMany({
        where: { clientHash: { in: counters.map(({ key }) => key) } },
      }),
    { label: "throttle:read" },
  );
  const current = stored.filter((row) => row.windowStartedAt > ago(windowOf(row.clientHash)));
  const isFull = ({ key, limit }: Counter) =>
    current.some((row) => row.clientHash === key && row.failedCount >= limit);
  if (counters.some(isFull)) return null;

  // Counters that ran out start again from nothing. This also clears those of other visitors, so
  // forged addresses cannot fill the table.
  if (current.length < counters.length) {
    await prisma.loginAttempt.deleteMany({
      where: {
        OR: [
          { windowStartedAt: { lte: ago(DAY_MS) } },
          {
            windowStartedAt: { lte: ago(WINDOW_MS) },
            NOT: { clientHash: { startsWith: DAY_PREFIX } },
          },
        ],
      },
    });
  }

  const claimed: Counter[] = [];
  let isLast = false;
  for (const counter of counters) {
    const { failedCount } = await prisma.loginAttempt.upsert({
      where: { clientHash: counter.key },
      create: { clientHash: counter.key, failedCount: 1, windowStartedAt: now },
      update: {
        failedCount: { increment: 1 },
        ...(counter.restarts && { windowStartedAt: now }),
      },
      select: { failedCount: true },
    });
    claimed.push(counter);
    // Other requests of the same burst were faster.
    if (failedCount > counter.limit) {
      await takeBack(claimed);
      return null;
    }
    isLast ||= failedCount === counter.limit;
  }
  return { isLast };
}

async function takeBack(counters: Counter[]): Promise<void> {
  for (const { key } of counters) {
    await prisma.loginAttempt.updateMany({
      where: { clientHash: key, failedCount: { gt: 0 } },
      data: { failedCount: { decrement: 1 } },
    });
  }
}

// The two below never throw. If the database is away, the attempt stays counted, which is safe and
// must not undo a sign-in that worked.
const ignoreFailure = (error: unknown) =>
  safeLogger.warn("[Auth] A sign-in attempt stays counted:", error);

/** Takes back an attempt that says nothing about the password, such as one during an outage. */
export async function releaseAttempt(counters: Counters): Promise<void> {
  await takeBack(counters).catch(ignoreFailure);
}

/** Forgets the visitor's failures after the right password. */
export async function clearAttempts([own, ...shared]: Counters): Promise<void> {
  await prisma.loginAttempt
    .deleteMany({ where: { clientHash: own.key } })
    .then(() => takeBack(shared))
    .catch(ignoreFailure);
}

/**
 * An IPv6 connection comes with at least 2^64 addresses (a /64), and its owner can use a new one for
 * every attempt. All of them count as one visitor.
 */
function toVisitor(address: string): string {
  const ipv4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (ipv4 || !isIPv6(address)) return ipv4 ?? address;

  // Written out in one of many ways. The URL parser turns them all into the same one.
  const { hostname } = new URL(`http://[${address.split("%")[0]}]`);
  const [start, end] = hostname.slice(1, -1).split("::");
  const groups = start.split(":").filter(Boolean);
  const missing = 8 - groups.length - (end?.split(":").filter(Boolean).length ?? 0);
  const all = [...groups, ...Array<string>(missing).fill("0"), ...(end ? end.split(":") : [])];
  return `${all.slice(0, 4).join(":")}::/64`;
}

/**
 * Best available client address. For IPv6 it is the network.
 *
 * Render puts Cloudflare and its own proxies in front of the app, so the right-most forwarded hop
 * is one that all visitors share: counting by it would let anyone lock the owner out. Cloudflare
 * names the visitor in CF-Connecting-IP and refuses requests that bring their own. Other hosts
 * pass that header through unchecked, so there the right-most hop, added by our proxy, is used.
 */
export function getClientAddress(headers: Pick<Headers, "get">): string {
  if (process.env.RENDER === "true") {
    const visitor = headers.get("cf-connecting-ip")?.trim();
    if (visitor) return toVisitor(visitor);
  }

  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return toVisitor(forwarded?.at(-1) || headers.get("x-real-ip")?.trim() || "unknown");
}
