import { redirect } from "next/navigation";
import { TimeZoneSync } from "@/components/calendar/time-zone-sync";
import { InsightsView } from "@/components/insights/insights-view";
import { AppShell } from "@/components/layout/app-shell";
import { auth } from "@/lib/auth";
import { readActivity } from "@/lib/insights/activity";
import { computeStatistics, countByDay, yearsOf } from "@/lib/insights/statistics";
import { describeTimeZone } from "@/lib/utils/time-zone";

export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?callbackUrl=%2Finsights");
  const activity = await readActivity(session.user.id);
  const { timeZone, today } = activity;

  return (
    <AppShell>
      <TimeZoneSync saved={timeZone} today={today} />
      <InsightsView
        // All of them at once, so that another year is there without asking the server.
        periods={[null, ...yearsOf(activity)].map((year) => ({
          year,
          ...computeStatistics(activity, year),
        }))}
        days={countByDay(activity)}
        today={today}
        timeZone={describeTimeZone(timeZone ?? "UTC", new Date())}
      />
    </AppShell>
  );
}
