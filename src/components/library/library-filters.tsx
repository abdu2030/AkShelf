"use client";

import React from "react";
import {
  Layers,
  Clapperboard,
  Tv,
  Sparkles,
  RotateCcw,
  CheckCircle,
  PlayCircle,
  Bookmark,
  PauseCircle,
  MinusCircle,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { MediaType } from "@/components/title/media-card";
import { WatchStatusType, statusConfig } from "@/components/ui/status-badge";
import { SortField, SortDirection } from "@/lib/utils/sort";
import type { LibraryTag } from "@/lib/tags/tag";
import { LibrarySort } from "./library-sort";
import { LibraryTagFilter } from "./library-tag-filter";

export type MediaTypeFilter = "ALL" | MediaType;
export type StatusFilter = "ALL" | WatchStatusType;

export interface LibraryFilterCounts {
  byType?: Partial<Record<MediaTypeFilter, number>>;
  byStatus?: Partial<Record<StatusFilter, number>>;
  total?: number;
}

export interface LibraryFiltersProps {
  selectedType: MediaTypeFilter;
  onTypeChange: (type: MediaTypeFilter) => void;
  selectedStatus: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  tags?: LibraryTag[];
  selectedTag?: string | null;
  onTagChange?: (tag: string | null) => void;
  counts?: LibraryFilterCounts;
  onResetFilters?: () => void;
  sortField?: SortField;
  onSortFieldChange?: (field: SortField) => void;
  sortDirection?: SortDirection;
  onSortDirectionChange?: (direction: SortDirection) => void;
  className?: string;
}

const mediaTypeOptions: Array<{
  value: MediaTypeFilter;
  label: string;
}> = [
  { value: "ALL", label: "All" },
  { value: "MOVIE", label: "Movies" },
  { value: "TV", label: "TV Shows" },
  { value: "ANIME", label: "Anime" },
];

const statusFilterOptions: Array<{
  value: StatusFilter;
  label: string;
}> = [
  { value: "ALL", label: "All" },
  { value: "WATCHING", label: "Watching" },
  { value: "WATCHED", label: "Watched" },
  { value: "PLAN_TO_WATCH", label: "Plan to Watch" },
  { value: "ON_HOLD", label: "On Hold" },
  { value: "DROPPED", label: "Dropped" },
];

function MediaTypeFilterIcon({ type, className }: { type: MediaTypeFilter; className?: string }) {
  switch (type) {
    case "ALL":
      return <Layers className={className} aria-hidden="true" />;
    case "MOVIE":
      return <Clapperboard className={className} aria-hidden="true" />;
    case "TV":
      return <Tv className={className} aria-hidden="true" />;
    case "ANIME":
      return <Sparkles className={className} aria-hidden="true" />;
    default:
      return <Layers className={className} aria-hidden="true" />;
  }
}

function StatusFilterIcon({ status, className }: { status: StatusFilter; className?: string }) {
  switch (status) {
    case "ALL":
      return null;
    case "WATCHED":
      return <CheckCircle className={className} aria-hidden="true" />;
    case "WATCHING":
      return <PlayCircle className={className} aria-hidden="true" />;
    case "PLAN_TO_WATCH":
      return <Bookmark className={className} aria-hidden="true" />;
    case "ON_HOLD":
      return <PauseCircle className={className} aria-hidden="true" />;
    case "DROPPED":
      return <MinusCircle className={className} aria-hidden="true" />;
    default:
      return null;
  }
}

/**
 * Filter bar for library view adhering to UI/UX Spec 2, 3.1 & 4.2:
 * - Media type chips: All, Movies, TV, Anime with respective icons and counts.
 * - Watch status pills: All, Watching, Watched, Plan to Watch, On Hold, Dropped.
 * - Solid tinted badge colors for active status filters.
 * - Tags, if there are any.
 * - Reset button when active filter is applied.
 */
export function LibraryFilters({
  selectedType,
  onTypeChange,
  selectedStatus,
  onStatusChange,
  tags = [],
  selectedTag = null,
  onTagChange,
  counts,
  onResetFilters,
  sortField,
  onSortFieldChange,
  sortDirection,
  onSortDirectionChange,
  className,
}: LibraryFiltersProps) {
  const isFiltered = selectedType !== "ALL" || selectedStatus !== "ALL" || selectedTag !== null;

  const handleReset = () => {
    if (onResetFilters) {
      onResetFilters();
    } else {
      onTypeChange("ALL");
      onStatusChange("ALL");
      onTagChange?.(null);
    }
  };

  return (
    <div
      data-testid="library-filters"
      className={cn("border-b border-divider pb-6 space-y-3.5 mb-6", className)}
    >
      {/* Top Row: Media Type Filter Chips & Sorting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by media type" className="chip-row">
          {mediaTypeOptions.map((opt) => {
            const isSelected = selectedType === opt.value;
            const count = counts?.byType?.[opt.value];

            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={isSelected}
                data-testid={`filter-type-${opt.value.toLowerCase()}`}
                onClick={() => onTypeChange(opt.value)}
                className={cn(
                  "inline-flex items-center gap-2 min-h-11 px-3.5 rounded-lg text-xs font-semibold transition-all select-none cursor-pointer whitespace-nowrap",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
                  "active:scale-95",
                  isSelected
                    ? "bg-accent-fill text-accent-ink shadow-sm border border-divider"
                    : "glass-1 text-ink-soft hover:text-ink hover:glass-2 border border-divider hover:border-divider",
                )}
              >
                <MediaTypeFilterIcon type={opt.value} className="h-3.5 w-3.5 shrink-0" />
                <span>{opt.label}</span>
                {count !== undefined ? (
                  <span
                    className={cn(
                      "text-[11px] tabular-nums px-1.5 py-0.2 rounded-full",
                      isSelected ? "bg-black/10 text-accent-ink" : "bg-white/6 text-ink-muted",
                    )}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Right side: Sorting controls and Reset button */}
        <div className="flex items-center gap-2.5 ml-auto sm:ml-0 flex-wrap">
          {sortField && onSortFieldChange && sortDirection && onSortDirectionChange ? (
            <LibrarySort
              sortField={sortField}
              onSortFieldChange={onSortFieldChange}
              sortDirection={sortDirection}
              onSortDirectionChange={onSortDirectionChange}
            />
          ) : null}

          {/* Reset Filter Button */}
          {isFiltered ? (
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset all filters"
              data-testid="filter-reset-button"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors px-2.5 py-1.5 rounded-md hover:bg-white/6 active:scale-95"
            >
              <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Bottom Row: Watch Status Pills */}
      <div role="group" aria-label="Filter by watch status" className="chip-row">
        {statusFilterOptions.map((opt) => {
          const isSelected = selectedStatus === opt.value;
          const count = counts?.byStatus?.[opt.value];
          const isAll = opt.value === "ALL";
          const config = !isAll ? statusConfig[opt.value as WatchStatusType] : null;

          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={isSelected}
              data-testid={`filter-status-${opt.value.toLowerCase()}`}
              onClick={() => onStatusChange(opt.value)}
              className={cn(
                "inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg text-xs font-semibold transition-all select-none cursor-pointer whitespace-nowrap",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
                "active:scale-95",
                isAll
                  ? isSelected
                    ? "bg-accent-fill text-accent-ink shadow-sm border border-divider"
                    : "bg-white/4 hover:bg-white/8 text-ink-muted hover:text-ink border border-divider"
                  : isSelected && config
                    ? cn(config.badgeClass, "shadow-sm")
                    : "bg-white/4 hover:bg-white/8 text-ink-muted hover:text-ink border border-divider",
              )}
            >
              {!isAll && (
                <StatusFilterIcon
                  status={opt.value}
                  className={cn("h-3.5 w-3.5 shrink-0", isSelected ? "" : config?.dotClass)}
                />
              )}
              <span>{opt.label}</span>
              {count !== undefined ? (
                <span
                  className={cn(
                    "text-[10px] tabular-nums px-1 rounded-full",
                    isSelected ? "bg-black/20" : "bg-white/6 text-ink-muted",
                  )}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {onTagChange && (
        <LibraryTagFilter tags={tags} selectedTag={selectedTag} onTagChange={onTagChange} />
      )}
    </div>
  );
}
