import { redirect } from "next/navigation";
import { CalendarView, TimeZoneSync } from "@/components/calendar";
import { AppShell } from "@/components/layout/app-shell";
import { auth } from "@/lib/auth";
import { getCalendar } from "@/lib/releases/calendar";
import { describeTimeZone } from "@/lib/utils/time-zone";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?callbackUrl=%2Fcalendar");
  const { timeZone, today, days } = await getCalendar(session.user.id);

  return (
    <AppShell>
      <TimeZoneSync saved={timeZone} today={today} />
      <CalendarView
        days={days}
        today={today}
        timeZone={describeTimeZone(timeZone ?? "UTC", new Date())}
      />
    </AppShell>
  );
}
