import { redirect } from "next/navigation";
import { CalendarDays, Clock } from "lucide-react";
import { CalendarList, TimeZoneSync } from "@/components/calendar";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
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
      <TimeZoneSync saved={timeZone} />
      <div className="space-y-8 pb-12">
        <PageHeader
          title="Calendar"
          eyebrow="05 / Coming up"
          subtitle="New episodes and films of the titles you are watching or plan to watch."
          actions={
            <p className="flex items-center gap-2 text-xs text-ink-soft">
              <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
              Times in {describeTimeZone(timeZone ?? "UTC", new Date())}
            </p>
          }
        />
        {days.length > 0 ? (
          <CalendarList days={days} today={today} />
        ) : (
          <EmptyState
            icon={<CalendarDays />}
            headline="Nothing is coming up"
            body="Release dates are looked up once a day, so a title that you have just added can take until tomorrow."
            actionLabel="Search titles"
            actionHref="/search"
          />
        )}
      </div>
    </AppShell>
  );
}
