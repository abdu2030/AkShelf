import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decrypt, encrypt, hasEncryptionKey } from "./encryption";

const KEY = "a-key-for-tests-with-enough-characters";
const secret = Buffer.from("only for the owner");

describe("encryption of stored secrets", () => {
  beforeEach(() => vi.stubEnv("ENCRYPTION_KEY", KEY));
  afterEach(() => vi.unstubAllEnvs());

  it("gives back what was encrypted, and shows nothing of it", () => {
    const stored = encrypt(secret, "test:1");
    expect(decrypt(stored, "test:1")).toEqual(secret);
    expect(stored).not.toContain(secret.toString("base64"));
    // The same value looks different every time.
    expect(encrypt(secret, "test:1")).not.toBe(stored);
  });

  it("refuses a value that belongs to something else or was changed", () => {
    const stored = encrypt(secret, "test:1");
    expect(() => decrypt(stored, "test:2")).toThrow();

    const parts = stored.split(".");
    parts[3] = Buffer.from("something else...!").toString("base64");
    expect(() => decrypt(parts.join("."), "test:1")).toThrow();
    // A shortened tag would be easier to guess.
    parts[2] = Buffer.from(parts[2], "base64").subarray(0, 4).toString("base64");
    expect(() => decrypt(parts.join("."), "test:1")).toThrow();
    expect(() => decrypt("plain text", "test:1")).toThrow("Unknown encryption format");
  });

  it("cannot read anything with another key", () => {
    const stored = encrypt(secret, "test:1");
    vi.stubEnv("ENCRYPTION_KEY", `${KEY}2`);
    expect(() => decrypt(stored, "test:1")).toThrow();
  });

  it.each([undefined, "", "too-short", " ".repeat(40)])("refuses the key %j", (key) => {
    vi.stubEnv("ENCRYPTION_KEY", key);
    expect(hasEncryptionKey()).toBe(false);
    expect(() => encrypt(secret, "test:1")).toThrow("ENCRYPTION_KEY is missing or shorter");
  });
});
