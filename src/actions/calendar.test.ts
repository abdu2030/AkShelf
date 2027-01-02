import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { saveTimeZoneAction } from "./calendar";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { user: { update: vi.fn() } } }));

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
