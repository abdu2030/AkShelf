import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getClientAddress, LoginThrottle } from "./login-throttle";

function createThrottle(options = {}) {
  let time = 1_000_000;
  const throttle = new LoginThrottle({
    maxFailuresPerClient: 3,
    maxFailuresGlobal: 5,
    windowMs: 60_000,
    now: () => time,
    ...options,
  });
  return { throttle, advance: (ms: number) => (time += ms) };
}

describe("LoginThrottle", () => {
  it("blocks a client after the failure limit and reports the wait", () => {
    const { throttle } = createThrottle();
    throttle.recordAttempt("a");
    throttle.recordAttempt("a");
    expect(throttle.check("a").allowed).toBe(true);

    throttle.recordAttempt("a");
    expect(throttle.check("a")).toEqual({ allowed: false, retryAfterSeconds: 60 });
    expect(throttle.check("b").allowed).toBe(true);
  });

  it("allows the client again once the window has passed", () => {
    const { throttle, advance } = createThrottle();
    for (let i = 0; i < 3; i++) throttle.recordAttempt("a");
    advance(59_000);
    expect(throttle.check("a").allowed).toBe(false);
    advance(1_000);
    expect(throttle.check("a").allowed).toBe(true);
  });

  it("clears the client's failures after a successful sign in", () => {
    const { throttle } = createThrottle();
    for (let i = 0; i < 3; i++) throttle.recordAttempt("a");
    throttle.recordSuccess("a");
    expect(throttle.check("a").allowed).toBe(true);
  });

  it("does not count successful sign ins towards the global limit", () => {
    const { throttle } = createThrottle();
    for (let i = 0; i < 10; i++) {
      throttle.recordAttempt("owner");
      throttle.recordSuccess("owner");
    }
    expect(throttle.check("owner").allowed).toBe(true);
  });

  it("takes back only the latest attempt when it is cancelled", () => {
    const { throttle } = createThrottle();
    for (let i = 0; i < 3; i++) throttle.recordAttempt("a");
    throttle.cancelAttempt("a");
    expect(throttle.check("a").allowed).toBe(true);
    throttle.recordAttempt("a");
    expect(throttle.check("a").allowed).toBe(false);
  });

  it("limits guessing spread over many addresses", () => {
    const { throttle } = createThrottle();
    for (let i = 0; i < 5; i++) throttle.recordAttempt(`client-${i}`);
    expect(throttle.check("never-seen").allowed).toBe(false);
  });

  it("evicts the stalest client instead of growing without bound", () => {
    const { throttle } = createThrottle({ maxTrackedClients: 2, maxFailuresGlobal: 1000 });
    for (let i = 0; i < 3; i++) throttle.recordAttempt("old");
    throttle.recordAttempt("mid");
    throttle.recordAttempt("new");
    expect(throttle.check("old").allowed).toBe(true);
  });
});

describe("getClientAddress", () => {
  beforeEach(() => vi.stubEnv("RENDER", undefined));
  afterEach(() => vi.unstubAllEnvs());

  it("tells visitors apart on Render, where the last hop is shared by everyone", () => {
    vi.stubEnv("RENDER", "true");
    const from = (visitor: string) =>
      getClientAddress(
        new Headers({
          "cf-connecting-ip": visitor,
          "x-forwarded-for": `${visitor}, 172.68.10.1, 10.210.5.4`,
        }),
      );
    expect(from("198.51.100.9")).toBe("198.51.100.9");
    expect(from("203.0.113.7")).toBe("203.0.113.7");
  });

  it("ignores the Cloudflare header on other hosts, where a visitor can forge it", () => {
    const headers = new Headers({
      "cf-connecting-ip": "6.6.6.6",
      "x-forwarded-for": "203.0.113.9",
    });
    expect(getClientAddress(headers)).toBe("203.0.113.9");
  });

  it("uses the hop added by the closest proxy, not a client-supplied one", () => {
    const headers = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" });
    expect(getClientAddress(headers)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip and then to a shared bucket", () => {
    expect(getClientAddress(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(getClientAddress(new Headers())).toBe("unknown");
  });
});
