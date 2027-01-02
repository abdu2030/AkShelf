import { AppShell } from "@/components/layout/app-shell";
import { InsightsHeader } from "@/components/insights/insights-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function InsightsLoading() {
  return (
    <AppShell>
      <div className="space-y-8 pb-12">
        <InsightsHeader />
        <div aria-hidden="true" className="space-y-8">
          <Skeleton className="h-[46px] w-64 rounded-full" />
          <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
            <Skeleton className="col-span-2 h-60 rounded-[18px]" />
            <Skeleton className="h-44 rounded-[18px] lg:h-60" />
            <Skeleton className="h-44 rounded-[18px] lg:h-60" />
            <Skeleton className="col-span-2 h-44 rounded-[18px] sm:col-span-1 lg:col-span-2" />
            <Skeleton className="col-span-2 h-44 rounded-[18px] sm:col-span-1 lg:col-span-2" />
          </div>
          <Skeleton className="h-72 rounded-[18px]" />
          <Skeleton className="h-80 rounded-[18px]" />
        </div>
      </div>
    </AppShell>
  );
}
