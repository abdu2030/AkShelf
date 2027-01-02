import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasJobSecret } from "./job-secret";

const SECRET = "a-secret-for-tests-with-enough-characters";

const asks = (authorization?: string) =>
  hasJobSecret(
    new Request("http://localhost/api/jobs/releases", {
      headers: authorization === undefined ? {} : { authorization },
    }),
  );

describe("hasJobSecret", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("accepts the scheduler", () => {
    expect(asks(`Bearer ${SECRET}`)).toBe(true);
    vi.stubEnv("CRON_SECRET", ` ${SECRET}\n`);
    expect(asks(`Bearer ${SECRET}`)).toBe(true);
  });

  it.each([
    undefined,
    "",
    "Bearer",
    "Bearer wrong",
    SECRET,
    `Bearer ${SECRET}2`,
    `Basic ${SECRET}`,
  ])("refuses everyone else: %s", (authorization) => expect(asks(authorization)).toBe(false));

  it.each([undefined, "", "   ", "too-short"])(
    "refuses everyone while there is no secret that is long enough: %s",
    (secret) => {
      vi.stubEnv("CRON_SECRET", secret);
      expect(asks(`Bearer ${secret}`)).toBe(false);
      expect(asks("Bearer ")).toBe(false);
      expect(asks()).toBe(false);
    },
  );
});
