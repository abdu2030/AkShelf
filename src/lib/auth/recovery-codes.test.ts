import { describe, expect, it } from "vitest";
import { createRecoveryCodes, hashRecoveryCode } from "./recovery-codes";

describe("recovery codes", () => {
  it("are ten different codes without letters that look alike", () => {
    const codes = createRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){2}$/);
    }
  });

  it("may be typed in small letters, without dashes and with letters mixed up", () => {
    const hash = hashRecoveryCode("u1", "7K2QX-M01TD-90WHC");
    expect(hashRecoveryCode("u1", " 7k2qx m01td 90whc ")).toBe(hash);
    expect(hashRecoveryCode("u1", "7K2QXMOlTD9OWHC")).toBe(hash);
    expect(hashRecoveryCode("u1", "7K2QX-M01TD-90WHD")).not.toBe(hash);
  });

  it("have another hash for every user", () => {
    const code = "7K2QX-M01TD-90WHC";
    expect(hashRecoveryCode("u1", code)).not.toBe(hashRecoveryCode("u2", code));
  });
});
