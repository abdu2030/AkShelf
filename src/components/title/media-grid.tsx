"use client";

import React, { useEffect, useState, ViewTransition } from "react";
import { posterTransitionName } from "@/lib/motion/poster-handoff";
import { cn } from "@/lib/utils/cn";
import { MediaCard, MediaCardProps, MediaCardSkeleton } from "./media-card";

export type GridDensity = "default" | "compact" | "spacious";

export interface MediaGridProps extends React.HTMLAttributes<HTMLElement> {
  items?: MediaCardProps[];
  renderItem?: (item: MediaCardProps, index: number) => React.ReactNode;
  children?: React.ReactNode;
  isLoading?: boolean;
  skeletonCount?: number;
  emptyState?: React.ReactNode;
  density?: GridDensity;
  as?: "div" | "section" | "ul";
  /**
   * Cards glide to their new place when items are filtered or sorted inside a React transition,
   * and posters travel to the title page. Use it for one grid per page: names must be unique.
   */
  animated?: boolean;
}

/** Each moving card is a separate browser snapshot, so very long shelves switch instantly. */
const MAX_ANIMATED_ITEMS = 80;
/** The staggered entrance in motion.css: its longest delay plus its duration. */
const ENTRANCE_MS = 495 + 620;
/** Posters in the widest first row are loaded early: one of them is the largest paint. */
const FIRST_ROW_ITEMS = 6;

export interface MediaGridSkeletonProps extends React.HTMLAttributes<HTMLElement> {
  count?: number;
  density?: GridDensity;
  as?: "div" | "section" | "ul";
}

const densityClasses: Record<GridDensity, string> = {
  default:
    "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-6 gap-4 sm:gap-5 md:gap-6",
  compact:
    "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3 sm:gap-4 md:gap-4",
  spacious:
    "grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-5 sm:gap-6 md:gap-8",
};

/**
 * Skeleton loading state for the MediaGrid.
 * Renders multiple MediaCardSkeleton items across responsive column breakpoints.
 */
export function MediaGridSkeleton({
  count = 12,
  density = "default",
  className,
  as: Component = "div",
  ...props
}: MediaGridSkeletonProps) {
  return (
    <Component
      aria-busy="true"
      aria-label="Loading media library items"
      data-testid="media-grid-skeleton"
      className={cn("w-full", densityClasses[density], className)}
      {...props}
    >
      {Array.from({ length: count }).map((_, index) => (
        <MediaCardSkeleton key={`skeleton-${index}`} />
      ))}
    </Component>
  );
}

/**
 * Responsive grid container for MediaCard elements.
 * Adheres to UI/UX Spec 9.10, 8.2 & 16.1:
 * - Direct placement on aurora (zero extra blur budget).
 * - Breakpoint-aware columns: 2 on mobile (<480px), 3 on sm, 4 on md/lg, 5 on xl, 6 on 2xl.
 * - Built-in skeleton loading state and empty state support.
 */
export function MediaGrid({
  items,
  renderItem,
  children,
  isLoading = false,
  skeletonCount = 12,
  emptyState,
  density = "default",
  className,
  as: Component = "div",
  animated = false,
  ...props
}: MediaGridProps) {
  // Sorting moves cards in the page, which would start their entrance again and hide them.
  const [hasEntered, setHasEntered] = useState(false);
  useEffect(() => {
    if (!animated) return;
    const timer = setTimeout(() => setHasEntered(true), ENTRANCE_MS);
    return () => clearTimeout(timer);
  }, [animated]);

  // If in loading state, render the skeleton grid
  if (isLoading) {
    return (
      <MediaGridSkeleton
        count={skeletonCount}
        density={density}
        className={className}
        as={Component}
        {...props}
      />
    );
  }

  const hasItems = Boolean(items && items.length > 0);
  const hasChildren = Boolean(children);
  const movesCards = animated && Boolean(items && items.length <= MAX_ANIMATED_ITEMS);

  // If empty and emptyState is provided, render the empty state
  if (!hasItems && !hasChildren && emptyState) {
    return <div data-testid="media-grid-empty-container">{emptyState}</div>;
  }

  return (
    <Component
      data-testid="media-grid"
      className={cn(
        "w-full",
        animated && !hasEntered && "stagger",
        densityClasses[density],
        className,
      )}
      {...props}
    >
      {hasChildren
        ? children
        : items?.map((item, index) => {
            if (renderItem) return renderItem(item, index);

            const key = item.id ?? `media-item-${index}`;
            if (!animated) return <MediaCard key={key} {...item} />;

            const card = (
              <MediaCard
                priority={index < FIRST_ROW_ITEMS}
                {...item}
                posterName={posterTransitionName(String(item.id))}
              />
            );
            if (!movesCards) return <React.Fragment key={key}>{card}</React.Fragment>;
            return (
              <ViewTransition
                key={key}
                update="card-shift"
                enter="card-in"
                exit="card-out"
                default="none"
              >
                {card}
              </ViewTransition>
            );
          })}
    </Component>
  );
}

// Re-exports for convenience
export const TitleGrid = MediaGrid;
export const TitleGridSkeleton = MediaGridSkeleton;
