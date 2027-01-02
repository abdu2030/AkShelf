import React from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DayView, HistoryList } from "@/components/history";
import { auth } from "@/lib/auth";
import { getWatchHistory } from "@/lib/history/service";
import { readDay } from "@/lib/insights/day";
import { isRealDay } from "@/lib/releases/month";

export const dynamic = "force-dynamic";

/** What was watched on a day, where the heatmap leads to */
async function showDay(day: string) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=${encodeURIComponent(`/history?day=${day}`)}`);
  }
  const { entries } = await readDay(session.user.id, day);
  return <DayView day={day} entries={entries} />;
}

async function showEverything() {
  const { items, totalCount, hasMore } = await getWatchHistory({ limit: 50, offset: 0 });
  return <HistoryList initialItems={items} totalCount={totalCount} initialHasMore={hasMore} />;
}

export interface HistoryPageProps {
  searchParams: Promise<{ day?: string | string[] }>;
}

export default async function HistoryPage({ searchParams }: HistoryPageProps) {
  const { day } = await searchParams;
  const isDay = typeof day === "string" && isRealDay(day);
  const content = await (isDay ? showDay(day) : showEverything());

  return (
    <AppShell>
      <div className="space-y-8 pb-12">
        <PageHeader
          title="History"
          eyebrow="06 / The journal"
          subtitle={
            isDay
              ? "What you watched on one day."
              : "Chronological activity log of what you watched and rated."
          }
        />
        {content}
      </div>
    </AppShell>
  );
}
