import { describe, expect, it } from "vitest";
import { codeAt, findStep, setupLink, toBase32 } from "./totp";

const secret = Buffer.from("12345678901234567890");

describe("codes of authenticator apps", () => {
  // The examples of RFC 6238, which have eight digits. Apps show the last six.
  it.each([
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])("agrees with the standard at second %i", (second, code) => {
    expect(codeAt(secret, Math.floor(second / 30))).toBe(code.slice(2));
  });

  it("accepts the code of the current step and of its neighbours only", () => {
    const step = 60_000_000;
    const now = step * 30_000 + 12_345;
    const found = [-2, -1, 0, 1, 2].map((offset) =>
      findStep(secret, codeAt(secret, step + offset), now),
    );
    expect(found).toEqual([null, step - 1, step, step + 1, null]);
  });

  it.each(["", "12345", "1234567", "12345a", "１２３４５６"])("refuses %j", (code) => {
    expect(findStep(secret, code)).toBeNull();
  });

  it("writes a secret as apps expect it", () => {
    expect(toBase32(secret)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(toBase32(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
  });

  it("names the account in the link", () => {
    const link = new URL(setupLink("ABC234", "me+films@example.com"));
    expect(link.protocol).toBe("otpauth:");
    expect(decodeURIComponent(link.pathname)).toMatch(/AkShelf:me\+films@example\.com$/);
    expect(Object.fromEntries(link.searchParams)).toEqual({ secret: "ABC234", issuer: "AkShelf" });
  });
});
