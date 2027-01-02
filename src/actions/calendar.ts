"use server";

import { refresh } from "next/cache";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { currentClient, type Client } from "@/lib/auth/security-log";
import { prisma } from "@/lib/db";
import { makeCalendarLink, removeCalendarLink } from "@/lib/releases/calendar-link";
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

export interface CalendarLinkAnswer {
  /** The secret of the new link, which is never shown again. */
  token?: string;
  error?: string;
}

async function changeLink(
  change: (userId: string, client: Client) => Promise<string | void>,
): Promise<CalendarLinkAnswer> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { error: SIGNED_OUT_MESSAGE };
    const token = (await change(session.user.id, await currentClient())) ?? undefined;
    refresh();
    return { token };
  } catch (error) {
    safeLogger.error("[Calendar] The calendar link could not be changed:", error);
    return { error: `Nothing was changed. ${SHELF_UNAVAILABLE_MESSAGE}` };
  }
}

/** Makes a link for calendar apps. The one before stops working. */
export async function makeCalendarLinkAction(): Promise<CalendarLinkAnswer> {
  return changeLink(makeCalendarLink);
}

export async function removeCalendarLinkAction(): Promise<CalendarLinkAnswer> {
  return changeLink(removeCalendarLink);
}
