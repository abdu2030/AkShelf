/**
 * Slows down password guessing on the single owner account.
 *
 * Failures are counted per client address and across all addresses, because an attacker can
 * rotate addresses (or forge X-Forwarded-For on a host that does not overwrite it).
 * The global limit is much higher so that one noisy client does not lock the owner out.
 *
 * State lives in memory: it resets on deploy and is per instance on serverless hosts. It raises
 * the cost of guessing; it does not replace a strong password.
 */

export interface LoginThrottleOptions {
  maxFailuresPerClient?: number;
  maxFailuresGlobal?: number;
  windowMs?: number;
  /** Upper bound on tracked addresses, so forged headers cannot exhaust memory. */
  maxTrackedClients?: number;
  now?: () => number;
}

export interface ThrottleDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export class LoginThrottle {
  private readonly failures = new Map<string, number[]>();
  private globalFailures: number[] = [];
  private readonly maxFailuresPerClient: number;
  private readonly maxFailuresGlobal: number;
  private readonly windowMs: number;
  private readonly maxTrackedClients: number;
  private readonly now: () => number;

  constructor(options: LoginThrottleOptions = {}) {
    this.maxFailuresPerClient = options.maxFailuresPerClient ?? 5;
    this.maxFailuresGlobal = options.maxFailuresGlobal ?? 100;
    this.windowMs = options.windowMs ?? 15 * 60 * 1000;
    this.maxTrackedClients = options.maxTrackedClients ?? 1000;
    this.now = options.now ?? Date.now;
  }

  check(client: string): ThrottleDecision {
    const clientFailures = this.recent(this.failures.get(client) ?? []);
    this.globalFailures = this.recent(this.globalFailures);

    const waits = [
      this.waitFor(clientFailures, this.maxFailuresPerClient),
      this.waitFor(this.globalFailures, this.maxFailuresGlobal),
    ];
    const waitMs = Math.max(...waits);
    return { allowed: waitMs <= 0, retryAfterSeconds: Math.max(0, Math.ceil(waitMs / 1000)) };
  }

  /**
   * Counts an attempt as failed until recordSuccess() says otherwise. Call it before the slow
   * password comparison, so a burst of parallel requests cannot all pass check() first.
   */
  recordAttempt(client: string): void {
    const timestamp = this.now();
    const updated = [...this.recent(this.failures.get(client) ?? []), timestamp];
    // Re-inserting keeps the map ordered by latest activity, so eviction drops the stalest.
    this.failures.delete(client);
    this.failures.set(client, updated.slice(-this.maxFailuresPerClient));
    this.globalFailures = [...this.recent(this.globalFailures), timestamp].slice(
      -this.maxFailuresGlobal,
    );

    while (this.failures.size > this.maxTrackedClients) {
      const stalest = this.failures.keys().next().value;
      if (stalest === undefined) break;
      this.failures.delete(stalest);
    }
  }

  recordSuccess(client: string): void {
    this.failures.delete(client);
    this.globalFailures.pop();
  }

  /** Takes back the latest attempt, for one that ended before the password was checked. */
  cancelAttempt(client: string): void {
    this.failures.get(client)?.pop();
    this.globalFailures.pop();
  }

  private recent(timestamps: number[]): number[] {
    const cutoff = this.now() - this.windowMs;
    return timestamps.filter((timestamp) => timestamp > cutoff);
  }

  /** Milliseconds until the count drops below the limit; 0 when already below it. */
  private waitFor(timestamps: number[], limit: number): number {
    if (timestamps.length < limit) return 0;
    return timestamps[timestamps.length - limit] + this.windowMs - this.now();
  }
}

export const loginThrottle = new LoginThrottle();

/**
 * Best available client address.
 *
 * Render puts Cloudflare and its own proxies in front of the app, so the right-most forwarded hop
 * is one that all visitors share: counting by it would let anyone lock the owner out. Cloudflare
 * names the visitor in CF-Connecting-IP and refuses requests that bring their own. Other hosts
 * pass that header through unchecked, so there the right-most hop, added by our proxy, is used.
 */
export function getClientAddress(headers: Pick<Headers, "get">): string {
  if (process.env.RENDER === "true") {
    const visitor = headers.get("cf-connecting-ip")?.trim();
    if (visitor) return visitor;
  }

  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return forwarded?.at(-1) || headers.get("x-real-ip")?.trim() || "unknown";
}
