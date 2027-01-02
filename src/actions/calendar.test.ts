import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { makeCalendarLink, removeCalendarLink } from "@/lib/releases/calendar-link";
import { makeCalendarLinkAction, removeCalendarLinkAction, saveTimeZoneAction } from "./calendar";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { user: { update: vi.fn() } } }));
vi.mock("@/lib/auth/security-log", () => ({ currentClient: async () => "this browser" }));
vi.mock("@/lib/releases/calendar-link", () => ({
  makeCalendarLink: vi.fn(),
  removeCalendarLink: vi.fn(),
}));

describe("saveTimeZoneAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  });

  it("saves where the owner is, and shows the page again", async () => {
    await saveTimeZoneAction("Asia/Tokyo");
    expect(prisma.user.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "owner" },
      data: { timeZone: "Asia/Tokyo" },
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("saves nothing that is not a time zone, or without a session", async () => {
    await saveTimeZoneAction("Mars/Olympus");
    await saveTimeZoneAction({ set: "UTC" } as never);
    vi.mocked(auth).mockResolvedValue(null as never);
    await saveTimeZoneAction("Asia/Tokyo");
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("leaves the page alone if the database cannot be reached", async () => {
    vi.mocked(prisma.user.update).mockRejectedValue(new Error("down"));
    await saveTimeZoneAction("Asia/Tokyo");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("the actions of the calendar link", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
    vi.mocked(makeCalendarLink).mockResolvedValue("secret");
  });

  it("make and end the link of whoever is signed in", async () => {
    expect(await makeCalendarLinkAction()).toEqual({ token: "secret" });
    expect(makeCalendarLink).toHaveBeenCalledWith("owner", "this browser");
    expect(await removeCalendarLinkAction()).toEqual({});
    expect(removeCalendarLink).toHaveBeenCalledWith("owner", "this browser");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("do nothing without a session", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    for (const action of [makeCalendarLinkAction, removeCalendarLinkAction]) {
      expect(await action()).toEqual({ error: expect.stringContaining("signed out") });
    }
    expect(makeCalendarLink).not.toHaveBeenCalled();
    expect(removeCalendarLink).not.toHaveBeenCalled();
  });

  it("say that nothing was changed if the database is away", async () => {
    vi.mocked(makeCalendarLink).mockRejectedValue(new Error("down"));
    expect(await makeCalendarLinkAction()).toEqual({
      error: expect.stringContaining("Nothing was changed."),
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});
