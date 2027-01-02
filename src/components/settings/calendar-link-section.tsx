import { unstable_rethrow } from "next/navigation";
import {
  CalendarLinkSettings,
  type CalendarLinkState,
} from "@/components/settings/calendar-link-settings";
import { auth } from "@/lib/auth";
import { readCalendarLink } from "@/lib/releases/calendar-link";
import { safeLogger } from "@/lib/security/sanitizer";
import { formatAgo } from "@/lib/utils/format";

async function getState(): Promise<CalendarLinkState> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { status: "unavailable" };

    const link = await readCalendarLink(session.user.id);
    if (!link) return { status: "off" };
    return {
      status: "on",
      madeAt: link.createdAt.toISOString(),
      lastRead: link.lastReadAt && formatAgo(link.lastReadAt),
    };
  } catch (error) {
    // The rest of the page works without the database, so only this part says that it is away.
    unstable_rethrow(error);
    safeLogger.error("[Calendar] Could not read the calendar link:", error);
    return { status: "unavailable" };
  }
}

export async function CalendarLinkSection() {
  return <CalendarLinkSettings state={await getState()} />;
}
