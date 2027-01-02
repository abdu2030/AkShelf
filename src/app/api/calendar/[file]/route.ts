import { writeCalendarFile } from "@/lib/releases/calendar-file";
import { findCalendarOwner } from "@/lib/releases/calendar-link";
import { getRecentAndComing } from "@/lib/releases/calendar";
import { safeLogger } from "@/lib/security/sanitizer";

const answer = (status: number, body: string, headers?: Record<string, string>) =>
  new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });

/** The address of this app, as the calendar app wrote it. The server itself does not know it. */
function getOrigin({ url, headers }: Request): string | null {
  const host = headers.get("host") ?? "";
  if (!/^[\w.-]+(:\d+)?$/.test(host)) return null;
  const isSecure = (headers.get("x-forwarded-proto") ?? new URL(url).protocol).startsWith("https");
  return `${isSecure ? "https" : "http"}://${host}`;
}

/**
 * The owner's releases for a calendar app, at /api/calendar/<secret>.ics. The secret is the only
 * protection: these apps cannot sign in.
 */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  try {
    const { file } = await params;
    const userId = file.endsWith(".ics") ? await findCalendarOwner(file.slice(0, -4)) : null;
    if (!userId) return answer(404, "This calendar link does not exist, or it was turned off.");

    const now = new Date();
    const days = await getRecentAndComing(userId, now);
    return answer(200, writeCalendarFile(days, getOrigin(request), now), {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="akshelf.ics"',
    });
  } catch (error) {
    // Not 404, because some apps would throw the calendar away.
    safeLogger.error("[Calendar] The calendar file could not be made:", error);
    return answer(503, "The shelf cannot be reached right now.", { "Retry-After": "600" });
  }
}
