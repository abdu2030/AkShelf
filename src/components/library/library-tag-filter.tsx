"use client";

import React, { useState } from "react";
import { Check, TagIcon } from "lucide-react";
import { tagKey, type LibraryTag } from "@/lib/tags/tag";
import { cn } from "@/lib/utils/cn";

/** Folded up, the row has the most used tags. */
const FOLDED = 10;

export interface LibraryTagFilterProps {
  /** The most used ones first. */
  tags: LibraryTag[];
  selectedTag: string | null;
  onTagChange: (tag: string | null) => void;
}

/**
 * On a phone the row scrolls sideways, and a link can select a tag at its far end. Moves only the
 * row: `scrollIntoView` would also move the page, which going back leaves where it was.
 */
function revealInRow(chip: HTMLElement | null) {
  const row = chip?.parentElement;
  if (row) row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
}

export function LibraryTagFilter({ tags, selectedTag, onTagChange }: LibraryTagFilterProps) {
  const selectedKey = selectedTag === null ? null : tagKey(selectedTag);
  const [isUnfolded, setIsUnfolded] = useState(false);
  // Stays in the folded row when it is switched off: the keyboard focus is still on it.
  const [lastKey, setLastKey] = useState(selectedKey);
  if (tags.length === 0) return null;

  const isSelected = (tag: LibraryTag) => tagKey(tag.name) === selectedKey;
  const shown = isUnfolded
    ? tags
    : tags.filter((tag, i) => i < FOLDED || isSelected(tag) || tagKey(tag.name) === lastKey);
  const chipClass = cn(
    "inline-flex min-h-11 max-w-60 cursor-pointer select-none items-center gap-2 whitespace-nowrap rounded-lg px-3",
    "border text-xs font-semibold transition-all active:scale-95",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
  );

  return (
    <div role="group" aria-label="Filter by tag" className="chip-row relative">
      <TagIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
      {shown.map((tag) => (
        <button
          key={tagKey(tag.name)}
          ref={isSelected(tag) ? revealInRow : undefined}
          type="button"
          aria-pressed={isSelected(tag)}
          data-tag-color={tag.color}
          title={tag.name}
          onClick={() => {
            setLastKey(tagKey(tag.name));
            onTagChange(isSelected(tag) ? null : tag.name);
          }}
          className={cn(
            chipClass,
            "tag-filter",
            !isSelected(tag) && "text-ink-muted hover:text-ink",
          )}
        >
          {isSelected(tag) ? (
            <Check className="tag-check h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <span className="tag-dot mx-px h-3 w-3" />
          )}
          <span dir="auto" className="min-w-0 truncate">
            {tag.name}
          </span>
          <span className="rounded-full bg-white/6 px-1 text-[10px] tabular-nums">
            {tag.itemIds.length}
          </span>
        </button>
      ))}
      {tags.length > FOLDED && (
        <button
          type="button"
          aria-expanded={isUnfolded}
          onClick={() => setIsUnfolded(!isUnfolded)}
          className={cn(chipClass, "border-dashed border-divider text-accent hover:bg-white/6")}
        >
          {isUnfolded ? "Fewer tags" : `All ${tags.length} tags`}
        </button>
      )}
    </div>
  );
}
