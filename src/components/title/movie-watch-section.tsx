"use client";

import React, { useOptimistic, useRef, useTransition } from "react";
import { Check, CheckCheck, Clapperboard, RotateCcw, Calendar, Loader2 } from "lucide-react";
import { describeActionError, describeProblem } from "@/lib/utils/action-error";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";
import { LocalDate } from "@/components/ui/local-time";
import { useToast } from "@/components/ui/toast";
import { WatchStatusType } from "@/components/ui/status-badge";
import { MediaType } from "@/components/title/media-card";
import { undoProgressAction, updateTitleStatusAction } from "@/actions/tracking";
import type { ProgressChange } from "@/lib/validation/tracking";
import { keepOldDate } from "@/lib/watches/watch";

interface Film {
  titleExternalSource: "tmdb" | "anilist";
  titleExternalId: string;
  titleName: string;
  mediaType: MediaType;
  year?: number | null;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  overview?: string | null;
  currentStatus?: WatchStatusType | null;
  watchedAt?: string | null;
}

/** Marks a film as watched or unwatched. A change shows at once, and can be taken back. */
function useWatched({ currentStatus = null, watchedAt = null, ...film }: Film) {
  // What the page says is what is saved, so a change that failed disappears by itself.
  const saved = { status: currentStatus, watchedAt };
  const [shown, show] = useOptimistic(saved);
  const [isPending, startTransition] = useTransition();
  const { showToast, dismissToast } = useToast();
  const toastId = useRef("");
  const isWatched = shown.status === "WATCHED";

  const showError = (what: string, reason: string | undefined, retry: () => void) => {
    toastId.current = showToast({
      type: "error",
      message: describeProblem(what, reason),
      actionLabel: "Try again",
      onAction: retry,
    });
  };

  const undo = (before: typeof saved, change: ProgressChange) =>
    startTransition(async () => {
      show(before);
      const { titleExternalSource, titleExternalId } = film;
      const result = await undoProgressAction({
        titleExternalSource,
        titleExternalId,
        change,
      }).catch((thrown) => ({ success: false, error: describeActionError(thrown, "") }));
      if (!result.success) showError("Could not undo", result.error, () => undo(before, change));
    });

  const save = (isNowWatched: boolean) => {
    // An undo of an earlier change would mix with this one.
    dismissToast(toastId.current);
    startTransition(async () => {
      const now = new Date();
      const date = keepOldDate(watchedAt ? new Date(watchedAt) : null, isNowWatched ? now : null);
      const status = isNowWatched ? "WATCHED" : "PLAN_TO_WATCH";
      show({ status, watchedAt: date?.toISOString() ?? null });

      const result = await updateTitleStatusAction({ ...film, status }).catch((thrown) => ({
        success: false,
        error: describeActionError(thrown, ""),
        change: undefined,
      }));
      const { change } = result;
      if (!result.success) {
        showError("Could not save", result.error, () => save(isNowWatched));
        return;
      }
      toastId.current = showToast({
        type: "success",
        message: `Marked as ${isNowWatched ? "watched" : "unwatched"}: ${film.titleName}`,
        actionLabel: change && "Undo",
        onAction: change && (() => undo(saved, change)),
      });
    });
  };

  return {
    isWatched,
    watchedAt: shown.watchedAt,
    isPending,
    toggle: () => {
      if (!isPending) save(!isWatched);
    },
  };
}

export interface MovieWatchSectionProps extends Film {
  runtime?: number | null;
  className?: string;
}

/**
 * MovieWatchSection provides a one-click watch completion mechanism for movies and anime films,
 * matching the episode-checking experience available for TV and multi-episode series.
 *
 * Features:
 * - 32px accessible circular checkbox with instant visual feedback
 * - Runtime, release year, and watched date indicators
 * - One-click "Mark as Watched" / "Watched" toggle with Undo
 */
export function MovieWatchSection({ runtime, className, ...film }: MovieWatchSectionProps) {
  const { titleName, year } = film;
  const { isWatched, watchedAt, isPending, toggle } = useWatched(film);

  // Format runtime: e.g. "2h 10m" or "116m"
  const formattedRuntime = runtime
    ? runtime >= 60
      ? `${Math.floor(runtime / 60)}h ${runtime % 60 > 0 ? `${runtime % 60}m` : ""}`.trim()
      : `${runtime}m`
    : null;

  return (
    <section
      aria-labelledby="movie-watch-heading"
      className={cn(
        "glass-1 rounded-[24px] p-5 sm:p-6 border border-divider shadow-lg space-y-4",
        className,
      )}
    >
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <h2
          id="movie-watch-heading"
          className="text-xs font-bold uppercase tracking-wider text-accent flex items-center gap-1.5"
        >
          <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
          Feature Film Watch Progress
        </h2>
        <span className="text-xs text-ink-muted font-medium">
          {isWatched ? (
            <span className="inline-flex items-center gap-1 text-status-watched-text font-semibold">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Completed
            </span>
          ) : (
            "Single Episode / Movie"
          )}
        </span>
      </div>

      {/* Main Interactive Row (matching EpisodeRow tactile design) */}
      <div
        className={cn(
          "group relative flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4 sm:flex-nowrap sm:p-5 rounded-2xl transition-all select-none min-h-[72px]",
          "glass-2 border transition-all duration-200",
          isWatched
            ? "border-emerald-500/30 bg-emerald-500/5 shadow-inner"
            : "border-divider hover:border-divider bg-white/5",
        )}
      >
        {/* Left Side: Checkbox + Title + Metadata */}
        <div className="flex min-w-0 flex-1 basis-full items-center gap-4 sm:basis-0">
          {/* Accessible Checkbox: 32px circle inside 48px hit area */}
          <button
            type="button"
            role="checkbox"
            aria-checked={isWatched}
            aria-label={
              isWatched ? `Mark ${titleName} as unwatched` : `Mark ${titleName} as watched`
            }
            aria-disabled={isPending}
            onClick={toggle}
            className={cn(
              "relative flex items-center justify-center shrink-0 w-8 h-8 rounded-full border-2 transition-all duration-200",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
              isWatched
                ? "bg-emerald-500 border-emerald-500 text-white shadow-md shadow-emerald-500/30 hover:bg-emerald-600 hover:border-emerald-600 cursor-pointer"
                : "border-divider hover:border-accent hover:bg-accent/10 text-transparent hover:text-accent/60 cursor-pointer",
              isPending && "opacity-60 cursor-wait",
            )}
          >
            {isPending ? (
              <Loader2 className="w-4 h-4 animate-spin text-ink" aria-hidden="true" />
            ) : (
              <Check
                className={cn(
                  "w-4 h-4 transition-transform duration-150",
                  isWatched
                    ? "scale-100 opacity-100"
                    : "scale-75 opacity-0 group-hover:opacity-100 group-hover:scale-100",
                )}
                strokeWidth={3}
                aria-hidden="true"
              />
            )}
          </button>

          {/* Film Title and Metadata */}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-display font-semibold text-ink sm:truncate [overflow-wrap:anywhere]">
                {titleName}
              </h3>
              {isWatched && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-status-watched-text border border-emerald-500/20">
                  <CheckCheck className="w-3 h-3" aria-hidden="true" />
                  Watched
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-ink-muted flex-wrap">
              {year && <span>{year}</span>}
              {year && formattedRuntime && <span>•</span>}
              {formattedRuntime && <span>{formattedRuntime}</span>}
              {(year || formattedRuntime) && (watchedAt || !isWatched) && <span>•</span>}
              {watchedAt && isWatched && (
                <span className="inline-flex items-center gap-1 text-ink-soft">
                  <Calendar className="w-3 h-3 text-accent" aria-hidden="true" />
                  Watched: <LocalDate date={watchedAt} />
                </span>
              )}
              {!isWatched && (
                <span className="text-ink-soft">Click checkbox to mark as completed</span>
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Primary Quick Action Button */}
        <div className="ml-12 flex shrink-0 items-center gap-2 sm:ml-0">
          <Button
            type="button"
            variant={isWatched ? "secondary" : "primary"}
            size="small"
            aria-disabled={isPending}
            onClick={toggle}
            className={cn(
              "font-semibold text-xs transition-all",
              isWatched
                ? "border-divider hover:border-red-500/40 hover:text-error hover:bg-red-500/10"
                : "bg-accent hover:opacity-95 text-white shadow-sm",
            )}
          >
            {isWatched ? (
              <>
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Mark Unwatched
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Mark as Watched
              </>
            )}
          </Button>
        </div>
      </div>
    </section>
  );
}

export interface MovieQuickCheckButtonProps extends Film {
  className?: string;
}

/**
 * MovieQuickCheckButton is a compact pill-sized toggle button designed for the
 * "Your Shelf" panel to give one-click "Watched" completion for movies right beside StatusSelector.
 */
export function MovieQuickCheckButton({ className, ...film }: MovieQuickCheckButtonProps) {
  const { isWatched, isPending, toggle } = useWatched(film);

  return (
    <button
      type="button"
      onClick={toggle}
      aria-disabled={isPending}
      aria-label={
        isWatched
          ? `Watched: ${film.titleName}. Mark as unwatched`
          : `Mark Watched: ${film.titleName}`
      }
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all select-none cursor-pointer",
        isWatched
          ? "bg-emerald-500/15 text-status-watched-text border border-emerald-500/30 hover:bg-emerald-500/25"
          : "glass-1 hover:glass-2 border border-divider hover:border-divider text-ink-soft hover:text-ink",
        isPending && "opacity-70 cursor-wait",
        className,
      )}
    >
      {isPending ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" aria-hidden="true" />
      ) : (
        <Check
          className={cn("w-3.5 h-3.5", isWatched ? "text-status-watched-text" : "text-ink-muted")}
          strokeWidth={isWatched ? 3 : 2}
          aria-hidden="true"
        />
      )}
      <span>{isWatched ? "Watched" : "Mark Watched"}</span>
    </button>
  );
}
