"use client";

import React from "react";
import { useParams } from "next/navigation";
import { SharedPoster } from "@/components/motion/shared-poster";
import { Skeleton } from "@/components/ui/skeleton";
import { posterTransitionName, recallPoster } from "@/lib/motion/poster-handoff";
import { heroPosterClass } from "./title-hero";

/** Hero placeholder that already shows the poster the visitor just clicked. */
export function TitleHeroSkeleton() {
  const { id } = useParams<{ id: string }>();
  const posterName = posterTransitionName(id);
  const posterSrc = recallPoster(posterName);

  return (
    <div aria-hidden="true" className="artwork-stage">
      <div className="p-6 sm:p-8 lg:p-10 flex flex-col sm:flex-row items-start gap-6 sm:gap-8">
        <SharedPoster name={posterName}>
          <div className={heroPosterClass}>
            {posterSrc ? (
              // The exact file the card displayed, straight from the browser cache.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={posterSrc} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <Skeleton className="absolute inset-0 rounded-none" />
            )}
          </div>
        </SharedPoster>
        <div className="flex-1 w-full space-y-4">
          <Skeleton className="h-3 w-32 rounded-md" />
          <Skeleton className="h-4 w-44 rounded-md" />
          <Skeleton className="h-12 w-3/4 rounded-lg" />
          <Skeleton className="h-6 w-28 rounded-full" />
          <Skeleton className="h-20 max-w-[65ch] rounded-xl" />
        </div>
      </div>
    </div>
  );
}
