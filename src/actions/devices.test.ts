import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "next/cache";
import { signOutDeviceAction, signOutOtherDevicesAction } from "./devices";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { currentClient } from "@/lib/auth/security-log";
import { moveSessionCookie } from "@/lib/auth/session-cookie";
import { endDevice, endOtherDevices } from "@/lib/auth/session-store";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ currentClient: vi.fn() }));
vi.mock("@/lib/auth/session-cookie", () => ({ moveSessionCookie: vi.fn() }));
vi.mock("@/lib/auth/session-store", () => ({ endDevice: vi.fn(), endOtherDevices: vi.fn() }));

const client = { device: "Firefox on Windows", clientHash: "here" };

describe("device actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" }, sessionId: "this-one" } as never);
    vi.mocked(currentClient).mockResolvedValue(client);
    vi.mocked(endDevice).mockResolvedValue(true);
  });

  it("signs out one device of the owner", async () => {
    expect(await signOutDeviceAction("phone")).toEqual({});
    expect(endDevice).toHaveBeenCalledWith("u1", "phone", client);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("says when it was signed out already, and shows the new list", async () => {
    vi.mocked(endDevice).mockResolvedValue(false);
    expect((await signOutDeviceAction("phone")).error).toContain("already");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses this device, and what is not an id", async () => {
    expect((await signOutDeviceAction("this-one")).error).toContain("Log out");
    // Anything can be sent to an action.
    for (const id of [undefined, { not: "" }, ["phone"]]) {
      expect((await signOutDeviceAction(id as never)).error).toBeTruthy();
    }
    expect(endDevice).not.toHaveBeenCalled();
  });

  it("signs out all others and keeps this one", async () => {
    vi.mocked(endOtherDevices).mockResolvedValue("new-id");
    expect(await signOutOtherDevicesAction()).toEqual({});
    expect(endOtherDevices).toHaveBeenCalledWith("u1", "this-one", client);
    expect(moveSessionCookie).toHaveBeenCalledWith("new-id");
  });

  it("does nothing for a visitor who is not signed in", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    expect(await signOutDeviceAction("phone")).toEqual({ error: SIGNED_OUT_MESSAGE });
    expect(await signOutOtherDevicesAction()).toEqual({ error: SIGNED_OUT_MESSAGE });
    expect(endDevice).not.toHaveBeenCalled();
    expect(endOtherDevices).not.toHaveBeenCalled();
  });

  it("says that nothing changed when the database is away", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(endOtherDevices).mockRejectedValue(new Error("Query failed"));
    expect(await signOutOtherDevicesAction()).toEqual({
      error: `Nothing was changed. ${SHELF_UNAVAILABLE_MESSAGE}`,
    });
  });
});
