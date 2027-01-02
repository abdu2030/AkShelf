import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRecentAndComing } from "@/lib/releases/calendar";
import { findCalendarOwner } from "@/lib/releases/calendar-link";
import { GET } from "./route";

vi.mock("@/lib/releases/calendar", () => ({ getRecentAndComing: vi.fn() }));
vi.mock("@/lib/releases/calendar-link", () => ({ findCalendarOwner: vi.fn() }));

const ask = (file: string, headers: Record<string, string> = {}) =>
  GET(new Request(`http://localhost:10000/api/calendar/${file}`, { headers }), {
    params: Promise.resolve({ file }),
  });

describe("GET /api/calendar/[file]", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(findCalendarOwner).mockImplementation(async (token) =>
      token === "secret" ? "owner" : null,
    );
    vi.mocked(getRecentAndComing).mockResolvedValue([
      {
        day: "2027-01-06",
        entries: [
          {
            id: "t1:1:2",
            href: "/title/tmdb:1?type=TV",
            title: "Severance",
            type: "TV",
            posterUrl: null,
            season: 1,
            firstEpisode: 2,
            lastEpisode: 2,
            airsAt: null,
            time: null,
          },
        ],
      },
    ]);
  });

  it("gives the calendar of the owner, which nobody may keep a copy of", async () => {
    const response = await ask("secret.ics");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(getRecentAndComing).toHaveBeenCalledWith("owner", expect.any(Date));
    expect(await response.text()).toContain("SUMMARY:Severance S1 E2");
  });

  it.each(["wrong.ics", "secret", ".ics", "secret.ics.ics", "secret.txt"])(
    "says nothing about the shelf at %s",
    async (file) => {
      const response = await ask(file);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(getRecentAndComing).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ host: "shelf.example", "x-forwarded-proto": "https" }, "https://shelf.example/title"],
    [{ host: "localhost:3000" }, "http://localhost:3000/title"],
    [{ host: "evil.example/a\\nb" }, null],
    [{}, null],
  ])("links to the address that was asked: %j", async (headers, expected) => {
    const file = await (await ask("secret.ics", headers as Record<string, string>)).text();
    if (expected) expect(file).toContain(`URL:${expected}`);
    else expect(file).not.toContain("URL:");
  });

  it("asks to come back later if the database is away", async () => {
    vi.mocked(findCalendarOwner).mockRejectedValue(new Error("connect ECONNREFUSED db.internal"));
    const response = await ask("secret.ics");
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("600");
    expect(await response.text()).not.toContain("db.internal");
  });
});
