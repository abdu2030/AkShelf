"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, BookmarkPlus, Check, Trash2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge, WatchStatusType, statusConfig } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { updateTitleStatusAction } from "@/actions/tracking";
import type { EntryExtras } from "@/lib/progress/extras";

export interface StatusSelectorProps {
  currentStatus?: WatchStatusType | null;
  titleExternalSource?: "tmdb" | "anilist";
  titleExternalId?: string;
  titleName?: string;
  mediaType?: "MOVIE" | "TV" | "ANIME";
  posterUrl?: string | null;
  backdropUrl?: string | null;
  year?: number | null;
  overview?: string | null;
  onStatusChange?: (newStatus: WatchStatusType | null) => void;
  className?: string;
}

const ALL_STATUSES: WatchStatusType[] = [
  "WATCHING",
  "WATCHED",
  "PLAN_TO_WATCH",
  "ON_HOLD",
  "DROPPED",
];

const listFormat = new Intl.ListFormat("en");

/** For example "your note, its 2 tags, and 1 rewatch". */
function describeExtras({ note, tags, rewatches }: EntryExtras): string {
  const parts = [
    note && "your note",
    tags > 0 && (tags === 1 ? "its tag" : `its ${tags} tags`),
    rewatches > 0 && `${rewatches} rewatch${rewatches === 1 ? "" : "es"}`,
  ];
  return listFormat.format(parts.filter((part) => part !== false));
}

export function StatusSelector({
  currentStatus,
  titleExternalSource,
  titleExternalId,
  titleName,
  mediaType,
  posterUrl,
  backdropUrl,
  year,
  overview,
  onStatusChange,
  className,
}: StatusSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [prevPropStatus, setPrevPropStatus] = useState(currentStatus);
  const [status, setStatus] = useState<WatchStatusType | null | undefined>(currentStatus);
  const [isPending, setIsPending] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  /** What is deleted with the title. Stays while the question fades out. */
  const [extras, setExtras] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();

  // Sync internal state if prop changes externally
  if (prevPropStatus !== currentStatus) {
    setPrevPropStatus(currentStatus);
    setStatus(currentStatus);
  }

  // Close dropdown on click outside or Escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    }

    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleSelect = async (newStatus: WatchStatusType | null, discardExtras = false) => {
    const previousStatus = status ?? null;
    const show = (value: WatchStatusType | null) => {
      setStatus(value);
      onStatusChange?.(value);
    };
    const isSaved = Boolean(titleExternalSource && titleExternalId);
    // The answer to a removal may be a question, so it is not shown before it is done.
    const waits = isSaved && newStatus === null && !discardExtras;

    if (!waits) show(newStatus);
    setIsOpen(false);
    setIsConfirming(false);

    if (titleExternalSource && titleExternalId) {
      setIsPending(true);
      try {
        const result = await updateTitleStatusAction({
          titleExternalSource,
          titleExternalId,
          status: newStatus,
          discardExtras,
          titleName,
          mediaType,
          posterUrl,
          backdropUrl,
          year,
          overview,
        });

        if (result.extras) {
          setExtras(describeExtras(result.extras));
          setIsConfirming(true);
        } else if (!result.success) throw new Error(result.error);
        else if (waits) show(newStatus);
      } catch (err) {
        if (!waits) show(previousStatus);
        showToast({
          type: "error",
          message: (err instanceof Error && err.message) || "Could not save the status. Try again.",
        });
      } finally {
        setIsPending(false);
      }
    }
  };

  return (
    <div ref={containerRef} className={cn("relative inline-block text-left", className)}>
      {/* Trigger Button */}
      {status ? (
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          disabled={isPending}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label={`Change watch status, currently ${statusConfig[status].label}`}
          className={cn(
            "group inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full text-xs font-semibold",
            "glass-1 hover:glass-2 border border-divider hover:border-divider transition-all cursor-pointer select-none",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            "min-h-[36px]",
            isPending && "opacity-75 cursor-wait",
          )}
        >
          <StatusBadge status={status} />
          {isPending ? (
            <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" aria-hidden="true" />
          ) : (
            <ChevronDown
              className={cn(
                "w-3.5 h-3.5 text-ink-muted group-hover:text-ink transition-transform duration-200",
                isOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          disabled={isPending}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label="Add title to shelf"
          className={cn(
            "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold",
            "bg-accent-fill hover:bg-accent-fill-hover text-white shadow-sm transition-all cursor-pointer select-none",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
            "min-h-[36px]",
            isPending && "opacity-75 cursor-wait",
          )}
        >
          {isPending ? (
            <Loader2 className="w-3.5 h-3.5 text-white animate-spin" aria-hidden="true" />
          ) : (
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>+ Add to Shelf</span>
          <ChevronDown
            className={cn(
              "w-3.5 h-3.5 text-white/80 transition-transform duration-200",
              isOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      )}

      {/* Glass Dropdown Menu */}
      {isOpen && (
        <div
          role="menu"
          aria-label="Select watch status"
          className={cn(
            "absolute left-0 mt-2 w-56 rounded-2xl glass-3 p-1.5 z-50 shadow-2xl",
            "border border-divider backdrop-blur-2xl animate-in fade-in-0 zoom-in-95 duration-150",
          )}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
            Update Status
          </div>

          <div className="space-y-0.5">
            {ALL_STATUSES.map((statKey) => {
              const cfg = statusConfig[statKey];
              const Icon = cfg.icon;
              const isSelected = status === statKey;

              return (
                <button
                  key={statKey}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelect(statKey)}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer text-left",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isSelected
                      ? "bg-white/15 text-ink font-semibold"
                      : "text-ink-soft hover:text-ink hover:bg-white/10",
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={cn("w-4 h-4 shrink-0", cfg.dotClass)} aria-hidden="true" />
                    <span>{cfg.label}</span>
                  </div>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Remove from shelf option if currently tracked */}
          {status && (
            <>
              <div className="my-1.5 border-t border-divider" />
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelect(null)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-colors cursor-pointer text-left"
              >
                <Trash2 className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>Remove from Shelf</span>
              </button>
            </>
          )}
        </div>
      )}

      <Dialog
        open={isConfirming}
        onOpenChange={(open) => {
          setIsConfirming(open);
          // The menu item that opened it is gone.
          if (!open) containerRef.current?.querySelector("button")?.focus();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove it with everything you added?</DialogTitle>
            <DialogDescription>
              Removing {titleName ? <strong>{titleName}</strong> : "this title"} from your shelf
              also deletes {extras}. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "secondary" })}>Keep it</DialogClose>
            <Button variant="danger" onClick={() => handleSelect(null, true)}>
              Remove everything
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
