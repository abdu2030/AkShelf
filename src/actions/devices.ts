"use server";

import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { currentClient } from "@/lib/auth/security-log";
import { moveSessionCookie } from "@/lib/auth/session-cookie";
import { endDevice, endOtherDevices } from "@/lib/auth/session-store";
import { safeLogger } from "@/lib/security/sanitizer";

export type DeviceAnswer = { error?: string };

/** Runs a change for whoever is signed in, and says that nothing happened when it fails. */
async function asOwner(
  change: (userId: string, sessionId: string) => Promise<DeviceAnswer>,
): Promise<DeviceAnswer> {
  try {
    const session = await auth();
    if (!session?.user?.id || !session.sessionId) return { error: SIGNED_OUT_MESSAGE };
    const answer = await change(session.user.id, session.sessionId);
    refresh();
    return answer;
  } catch (error) {
    safeLogger.error("[Auth] A device could not be signed out:", error);
    return { error: `Nothing was changed. ${SHELF_UNAVAILABLE_MESSAGE}` };
  }
}

/** Needs no password: getting rid of a stranger must be quick, and signing in again is easy. */
export async function signOutDeviceAction(deviceId: string): Promise<DeviceAnswer> {
  return asOwner(async (userId, sessionId) => {
    if (typeof deviceId !== "string") return { error: "That device is unknown." };
    if (deviceId === sessionId) return { error: "To sign out this device, use Log out." };

    const isEnded = await endDevice(userId, deviceId, await currentClient());
    return isEnded ? {} : { error: "That device was signed out already." };
  });
}

export async function signOutOtherDevicesAction(): Promise<DeviceAnswer> {
  return asOwner(async (userId, sessionId) => {
    const newSessionId = await endOtherDevices(userId, sessionId, await currentClient());
    if (newSessionId) await moveSessionCookie(newSessionId);
    return {};
  });
}
