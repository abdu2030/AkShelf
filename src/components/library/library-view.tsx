"use client";

import React, { startTransition, useOptimistic } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { LibraryHeader } from "@/components/library/library-header";
import { LibraryFilterCounts, sortMediaItems, LibraryEmptyState } from "@/components/library";
import { MediaGrid } from "@/components/title/media-grid";
import { MediaCardProps } from "@/components/title/media-card";
import { libraryHref, parseLibraryFilters, type LibraryFilterState } from "@/lib/library/filters";
import { tagKey, type LibraryTag } from "@/lib/tags/tag";

export interface LibraryViewProps {
  initialItems?: MediaCardProps[];
  tags?: LibraryTag[];
}

/**
 * Next.js keeps `useSearchParams` in step with `replaceState` and applies the change inside a
 * transition, which is what lets the cards glide. The address bar is read directly because the
 * sort control changes field and direction back to back, before the view renders again.
 */
function updateFilters(change: Partial<LibraryFilterState>) {
  const current = parseLibraryFilters(new URLSearchParams(window.location.search));
  const next = { ...current, ...change };
  window.history.replaceState(null, "", libraryHref(next));
  return next;
}

/** The buttons show a change at once, also when a long shelf needs a moment to show its cards. */
function LibraryControls({
  items,
  tags,
  filters,
}: {
  items: MediaCardProps[];
  tags: LibraryTag[];
  filters: LibraryFilterState;
}) {
  const [{ type, status, tag, sortField, sortDirection }, showFilters] = useOptimistic(filters);
  const change = (next: Partial<LibraryFilterState>) =>
    startTransition(() => showFilters(updateFilters(next)));

  // Calculate live counts across all tracked titles
  const counts: LibraryFilterCounts = {
    byType: {
      ALL: items.length,
      MOVIE: items.filter((i) => i.mediaType === "MOVIE").length,
      TV: items.filter((i) => i.mediaType === "TV").length,
      ANIME: items.filter((i) => i.mediaType === "ANIME").length,
    },
    byStatus: {
      ALL: items.length,
      WATCHING: items.filter((i) => i.status === "WATCHING").length,
      WATCHED: items.filter((i) => i.status === "WATCHED").length,
      PLAN_TO_WATCH: items.filter((i) => i.status === "PLAN_TO_WATCH").length,
      ON_HOLD: items.filter((i) => i.status === "ON_HOLD").length,
      DROPPED: items.filter((i) => i.status === "DROPPED").length,
    },
    total: items.length,
  };

  return (
    <LibraryHeader
      totalCount={items.length}
      selectedType={type}
      onTypeChange={(next) => change({ type: next })}
      selectedStatus={status}
      onStatusChange={(next) => change({ status: next })}
      tags={tags}
      selectedTag={tag}
      onTagChange={(next) => change({ tag: next })}
      counts={counts}
      onResetFilters={() => change({ type: "ALL", status: "ALL", tag: null })}
      sortField={sortField}
      onSortFieldChange={(next) => change({ sortField: next })}
      sortDirection={sortDirection}
      onSortDirectionChange={(next) => change({ sortDirection: next })}
    />
  );
}

export function LibraryView({ initialItems = [], tags = [] }: LibraryViewProps) {
  const filters = parseLibraryFilters(useSearchParams());
  const { type, status, tag: tagInLink, sortField, sortDirection } = filters;
  const tag = tags.find(({ name }) => tagInLink !== null && tagKey(name) === tagKey(tagInLink));
  const itemsWithTag = new Set(tag?.itemIds);

  // Filter items according to active type and status filters
  const filteredItems = initialItems.filter((item) => {
    const matchesType = type === "ALL" || item.mediaType === type;
    const matchesStatus = status === "ALL" || item.status === status;
    const matchesTag = tagInLink === null || itemsWithTag.has(String(item.id));
    return matchesType && matchesStatus && matchesTag;
  });

  // Sort filtered items according to selected sort criteria (Day 40)
  const sortedItems = sortMediaItems(filteredItems, sortField, sortDirection);

  return (
    <AppShell>
      <LibraryControls items={initialItems} tags={tags} filters={filters} />

      {sortedItems.length > 0 ? (
        <MediaGrid items={sortedItems} animated />
      ) : (
        <LibraryEmptyState
          hasAnyItems={initialItems.length > 0}
          selectedType={type}
          selectedStatus={status}
          selectedTag={
            tagInLink === null ? null : { name: tag?.name ?? tagInLink, isInUse: Boolean(tag) }
          }
          onResetFilters={() => updateFilters({ type: "ALL", status: "ALL", tag: null })}
          onClearOtherFilters={() => updateFilters({ type: "ALL", status: "ALL" })}
          onClearTypeFilter={() => updateFilters({ type: "ALL" })}
          onClearStatusFilter={() => updateFilters({ status: "ALL" })}
        />
      )}
    </AppShell>
  );
}
