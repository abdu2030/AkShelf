import React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TitleHeroSkeleton } from "@/components/title/title-hero-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function TitleDetailLoading() {
  return (
    <AppShell>
      <div className="space-y-8 pb-20">
        {/* Back Link Skeleton */}
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-28 rounded-md" />
        </div>

        <TitleHeroSkeleton />

        {/* Metadata & Season Episodes Skeleton */}
        <div aria-hidden="true" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <Skeleton className="h-6 w-40 rounded-md" />
            <div className="glass-1 p-6 rounded-2xl border border-divider space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-16 rounded-xl bg-white/5 animate-pulse" />
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <Skeleton className="h-6 w-32 rounded-md" />
            <div className="glass-1 p-5 rounded-2xl border border-divider space-y-3">
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-5/6 rounded-md" />
              <Skeleton className="h-4 w-2/3 rounded-md" />
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
