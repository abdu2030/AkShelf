import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function CalendarLoading() {
  return (
    <AppShell>
      <div className="space-y-8 pb-12">
        <PageHeader
          title="Calendar"
          eyebrow="05 / Coming up"
          subtitle="New episodes and films of the titles you are watching or plan to watch."
        />
        <div aria-hidden="true" className="space-y-8">
          {[2, 1, 3].map((rows, day) => (
            <div key={day} className="grid gap-3 md:grid-cols-[92px_1fr] md:gap-6">
              <Skeleton className="hidden h-[92px] rounded-2xl md:block" />
              <div>
                <Skeleton className="mb-3 h-5 w-40 rounded-md" />
                <Skeleton className="rounded-2xl" style={{ height: rows * 97 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
