import { describe, expect, it, vi } from "vitest";
import { RateLimiter } from "./rate-limiter";

describe("RateLimiter utility", () => {
  it("executes operations synchronously within maxRequests limit", async () => {
    const limiter = new RateLimiter({
      maxRequests: 5,
      perWindowMs: 1000,
    });

    const results: number[] = [];
    const tasks = [1, 2, 3].map((val) =>
      limiter.schedule(async () => {
        results.push(val);
        return val * 2;
      }),
    );

    const resolved = await Promise.all(tasks);
    expect(resolved).toEqual([2, 4, 6]);
    expect(results).toEqual([1, 2, 3]);
  });

  it("leaves slots free for others when work in the background asks it to", async () => {
    vi.useFakeTimers();
    try {
      const limiter = new RateLimiter({ maxRequests: 5, perWindowMs: 1000 });
      const done: string[] = [];
      const ask = (name: string, keepFree?: number) =>
        limiter.schedule(async () => void done.push(name), { keepFree });

      const background = ["b1", "b2", "b3", "b4"].map((name) => ask(name, 3));
      await vi.advanceTimersByTimeAsync(500);
      expect(done).toEqual(["b1", "b2"]);

      // Nobody has to wait for the background
      await Promise.all(["o1", "o2", "o3"].map((name) => ask(name)));
      expect(done).toEqual(["b1", "b2", "o1", "o2", "o3"]);

      // Three of the last second are still counted, so the background waits for them too
      await vi.advanceTimersByTimeAsync(600);
      expect(done).toHaveLength(5);
      await vi.advanceTimersByTimeAsync(500);
      await Promise.all(background);
      expect(done.slice(5).sort()).toEqual(["b3", "b4"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up right away when the wait would be too long", async () => {
    vi.useFakeTimers();
    try {
      const limiter = new RateLimiter({ maxRequests: 1, perWindowMs: 1000 });
      const operation = vi.fn(async () => "done");
      await limiter.schedule(operation, { maxWaitMs: 300 });

      await expect(limiter.schedule(operation, { maxWaitMs: 300 })).rejects.toThrow("waiting");
      expect(operation).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(800);
      const short = limiter.schedule(operation, { maxWaitMs: 300 });
      await vi.advanceTimersByTimeAsync(300);
      expect(await short).toBe("done");
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries on 429 rate limit errors with backoff", async () => {
    const limiter = new RateLimiter({
      maxRequests: 10,
      perWindowMs: 1000,
      maxRetries: 2,
      initialRetryDelayMs: 20,
    });

    let calls = 0;
    const result = await limiter.schedule(async () => {
      calls++;
      if (calls < 2) {
        throw new Error("HTTP 429: Too Many Requests");
      }
      return "recovered";
    });

    expect(result).toBe("recovered");
    expect(calls).toBe(2);
  });

  it("retries on server 500 error", async () => {
    const limiter = new RateLimiter({
      maxRequests: 10,
      perWindowMs: 1000,
      maxRetries: 3,
      initialRetryDelayMs: 10,
    });

    let calls = 0;
    const result = await limiter.schedule(async () => {
      calls++;
      if (calls === 1) {
        throw new Error("503 Service Unavailable");
      }
      return "success";
    });

    expect(result).toBe("success");
    expect(calls).toBe(2);
  });

  it("does not retry on client 404 or 400 errors", async () => {
    const limiter = new RateLimiter({
      maxRequests: 10,
      perWindowMs: 1000,
      maxRetries: 3,
      initialRetryDelayMs: 10,
    });

    let calls = 0;
    await expect(
      limiter.schedule(async () => {
        calls++;
        throw new Error("404 Not Found");
      }),
    ).rejects.toThrow("404 Not Found");

    expect(calls).toBe(1);
  });

  it("times out if operation exceeds configured timeoutMs", async () => {
    const limiter = new RateLimiter({
      maxRequests: 10,
      perWindowMs: 1000,
      maxRetries: 0,
    });

    await expect(
      limiter.schedule(
        async () => {
          await new Promise((res) => setTimeout(res, 200));
          return "too late";
        },
        { timeoutMs: 50 },
      ),
    ).rejects.toThrow("Operation timed out after 50ms");
  });

  it("clears timeout timer upon successful operation resolution", async () => {
    const limiter = new RateLimiter({
      maxRequests: 10,
      perWindowMs: 1000,
    });

    const result = await limiter.schedule(
      async () => {
        return "immediate-success";
      },
      { timeoutMs: 50 },
    );

    expect(result).toBe("immediate-success");
    // Wait past the timeout to ensure no orphan timer fires
    await new Promise((res) => setTimeout(res, 70));
  });
});
