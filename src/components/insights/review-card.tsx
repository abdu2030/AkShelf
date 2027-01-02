import React, { ViewTransition } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { STAGE_TRANSITION } from "./story/transition";

/** Opens the Year in Review, and grows into it. */
export function ReviewCard({ year, isOver }: { year: number; isOver: boolean }) {
  return (
    <ViewTransition name={STAGE_TRANSITION} share="story-open" default="none">
      <Link href={`/insights/${year}`} className="review-card" data-theme="dark">
        <span className="review-card-year" aria-hidden="true">
          {year}
        </span>
        <span className="relative min-w-0">
          <span className="block text-lg font-semibold tracking-tight text-ink sm:text-xl">
            Your {year} in review
          </span>
          <span className="block text-sm text-ink-soft">
            {isOver ? "The story of your year, in a minute." : "The story of your year so far."}
          </span>
        </span>
        <span className="review-card-play" aria-hidden="true">
          <Play className="h-5 w-5 translate-x-px fill-current" />
        </span>
      </Link>
    </ViewTransition>
  );
}
