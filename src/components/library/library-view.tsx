"use client";

import React from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { LibraryHeader } from "@/components/library/library-header";
import { LibraryFilterCounts, sortMediaItems, LibraryEmptyState } from "@/components/library";
import { MediaGrid } from "@/components/title/media-grid";
import { MediaCardProps } from "@/components/title/media-card";
import { libraryHref, parseLibraryFilters, type LibraryFilterState } from "@/lib/library/filters";

export interface LibraryViewProps {
  initialItems?: MediaCardProps[];
}

/**
 * Next.js keeps `useSearchParams` in step with `replaceState` and applies the change inside a
 * transition, which is what lets the cards glide. The address bar is read directly because the
 * sort control changes field and direction back to back, before the view renders again.
 */
function updateFilters(change: Partial<LibraryFilterState>) {
  const current = parseLibraryFilters(new URLSearchParams(window.location.search));
  window.history.replaceState(null, "", libraryHref({ ...current, ...change }));
}

export function LibraryView({ initialItems = [] }: LibraryViewProps) {
  const { type, status, sortField, sortDirection } = parseLibraryFilters(useSearchParams());

  // Calculate live counts across all tracked titles
  const counts: LibraryFilterCounts = {
    byType: {
      ALL: initialItems.length,
      MOVIE: initialItems.filter((i) => i.mediaType === "MOVIE").length,
      TV: initialItems.filter((i) => i.mediaType === "TV").length,
      ANIME: initialItems.filter((i) => i.mediaType === "ANIME").length,
    },
    byStatus: {
      ALL: initialItems.length,
      WATCHING: initialItems.filter((i) => i.status === "WATCHING").length,
      WATCHED: initialItems.filter((i) => i.status === "WATCHED").length,
      PLAN_TO_WATCH: initialItems.filter((i) => i.status === "PLAN_TO_WATCH").length,
      ON_HOLD: initialItems.filter((i) => i.status === "ON_HOLD").length,
      DROPPED: initialItems.filter((i) => i.status === "DROPPED").length,
    },
    total: initialItems.length,
  };

  // Filter items according to active type and status filters
  const filteredItems = initialItems.filter((item) => {
    const matchesType = type === "ALL" || item.mediaType === type;
    const matchesStatus = status === "ALL" || item.status === status;
    return matchesType && matchesStatus;
  });

  // Sort filtered items according to selected sort criteria (Day 40)
  const sortedItems = sortMediaItems(filteredItems, sortField, sortDirection);

  const handleResetFilters = () => updateFilters({ type: "ALL", status: "ALL" });

  return (
    <AppShell>
      <LibraryHeader
        totalCount={initialItems.length}
        selectedType={type}
        onTypeChange={(next) => updateFilters({ type: next })}
        selectedStatus={status}
        onStatusChange={(next) => updateFilters({ status: next })}
        counts={counts}
        onResetFilters={handleResetFilters}
        sortField={sortField}
        onSortFieldChange={(next) => updateFilters({ sortField: next })}
        sortDirection={sortDirection}
        onSortDirectionChange={(next) => updateFilters({ sortDirection: next })}
      />

      {sortedItems.length > 0 ? (
        <MediaGrid items={sortedItems} animated />
      ) : (
        <LibraryEmptyState
          hasAnyItems={initialItems.length > 0}
          selectedType={type}
          selectedStatus={status}
          onResetFilters={handleResetFilters}
          onClearTypeFilter={() => updateFilters({ type: "ALL" })}
          onClearStatusFilter={() => updateFilters({ status: "ALL" })}
        />
      )}
    </AppShell>
  );
}
