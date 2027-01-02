import { createHash, timingSafeEqual } from "node:crypto";
import { safeLogger } from "./sanitizer";

const MIN_LENGTH = 32;

/** Hashed, because only values of the same length can be compared in constant time. */
const hash = (value: string) => createHash("sha256").update(value).digest();

/** Whether a request comes from the scheduler, which is the only one that knows CRON_SECRET. */
export function hasJobSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (secret.length < MIN_LENGTH) {
    safeLogger.warn(`[Jobs] CRON_SECRET is missing or shorter than ${MIN_LENGTH} characters`);
    return false;
  }
  const sent = request.headers.get("authorization") ?? "";
  return timingSafeEqual(hash(sent), hash(`Bearer ${secret}`));
}
