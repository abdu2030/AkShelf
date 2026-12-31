import { createHmac, timingSafeEqual } from "node:crypto";

/** Codes of authenticator apps: RFC 6238 with the settings that every app supports. */

const STEP_MS = 30 * 1000;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The six digits that the app shows during a step of 30 seconds, counted since 1970. */
export function codeAt(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", secret).update(counter).digest();
  const number = hash.readUInt32BE(hash[hash.length - 1] & 0xf) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, "0");
}

/**
 * The step that a code belongs to, or null if it is wrong. The steps before and after the current
 * one count too, because clocks differ a little and typing takes time.
 */
export function findStep(secret: Buffer, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / STEP_MS);
  const isRight = (step: number) =>
    timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code));
  return [current, current - 1, current + 1].find(isRight) ?? null;
}

/** How apps expect a secret to be written. */
export function toBase32(bytes: Buffer): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? [])
    .map((group) => BASE32[parseInt(group.padEnd(5, "0"), 2)])
    .join("");
}

/** What the QR code holds. */
export function setupLink(secret: string, account: string): string {
  const issuer = "AkShelf";
  return `otpauth://totp/${issuer}:${encodeURIComponent(account)}?secret=${secret}&issuer=${issuer}`;
}
