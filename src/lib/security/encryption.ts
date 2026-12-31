import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts what must stay secret even from someone who has a copy of the database. The key is in
 * the environment only. What was encrypted cannot be read any more once the key is lost.
 */

const ALGORITHM = "aes-256-gcm";
const FORMAT = "v1";
const MIN_KEY_LENGTH = 32;

const configuredKey = () => process.env.ENCRYPTION_KEY?.trim() ?? "";

export const hasEncryptionKey = () => configuredKey().length >= MIN_KEY_LENGTH;

/** Every context gets its own key, so that a value copied to another place cannot be read there. */
function keyFor(context: string): Buffer {
  if (!hasEncryptionKey()) {
    throw new Error(`ENCRYPTION_KEY is missing or shorter than ${MIN_KEY_LENGTH} characters`);
  }
  return Buffer.from(hkdfSync("sha256", configuredKey(), "", `akshelf:${context}`, 32));
}

export function encrypt(value: Buffer, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, keyFor(context), iv);
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return [
    FORMAT,
    ...[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64")),
  ].join(".");
}

/** Throws if the value was changed, or encrypted with another key or context. */
export function decrypt(value: string, context: string): Buffer {
  const [format, ...parts] = value.split(".");
  if (format !== FORMAT || parts.length !== 3) throw new Error("Unknown encryption format");

  const [iv, tag, encrypted] = parts.map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv(ALGORITHM, keyFor(context), iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}
