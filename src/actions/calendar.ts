"use server";

import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { safeLogger } from "@/lib/security/sanitizer";
import { isTimeZone } from "@/lib/utils/time-zone";

/** Saves where the owner is, which only the browser knows, and shows the page with it. */
export async function saveTimeZoneAction(timeZone: string): Promise<void> {
  if (!isTimeZone(timeZone)) return;
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return;
    await prisma.user.update({ where: { id: userId }, data: { timeZone } });
  } catch (error) {
    // The page still shows the time zone that it uses, and the next visit tries again.
    safeLogger.error("[Calendar] Failed to save the time zone:", error);
    return;
  }
  refresh();
}
