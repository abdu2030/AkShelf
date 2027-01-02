import { beforeEach, describe, expect, it, vi } from "vitest";
import { refreshDueReleases } from "@/lib/releases/refresh";
import { POST } from "./route";

vi.mock("@/lib/releases/refresh", () => ({ refreshDueReleases: vi.fn() }));

const SECRET = "a-secret-for-tests-with-enough-characters";
const call = (secret: string, query = "") =>
  POST(
    new Request(`http://localhost/api/jobs/releases${query}`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
    }),
  );

describe("POST /api/jobs/releases", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("answers a wrong secret with 401, and does nothing", async () => {
    const response = await call("wrong", `?secret=${SECRET}`);
    expect(response.status).toBe(401);
    expect(refreshDueReleases).not.toHaveBeenCalled();
  });

  it("refreshes the titles after the given one", async () => {
    vi.mocked(refreshDueReleases).mockResolvedValue({ failed: 1, next: "t9" });
    const response = await call(SECRET, "?after=t4");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ failed: 1, next: "t9" });
    expect(refreshDueReleases).toHaveBeenCalledExactlyOnceWith("t4");
  });

  it("starts at the beginning, and hides why the database failed", async () => {
    vi.mocked(refreshDueReleases).mockRejectedValue(new Error("db.example.com refused"));
    const response = await call(SECRET);
    expect(refreshDueReleases).toHaveBeenCalledExactlyOnceWith("");
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("db.example.com");
  });
});
