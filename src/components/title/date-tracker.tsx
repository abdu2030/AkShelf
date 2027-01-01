"use client";

import React, { useRef, useState } from "react";
import {
  Calendar,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { describeActionError } from "@/lib/utils/action-error";
import { cn } from "@/lib/utils/cn";
import { formatDate, toDateInputValue, toDay } from "@/lib/utils/format";
import { updateTitleDatesAction } from "@/actions/tracking";
import { WatchStatusType } from "@/components/ui/status-badge";
import { LocalDate } from "@/components/ui/local-time";
import { useToast } from "@/components/ui/toast";

export interface DateTrackerProps {
  startedAt?: string | null;
  watchedAt?: string | null;
  titleExternalSource?: "tmdb" | "anilist";
  titleExternalId?: string;
  titleName?: string;
  mediaType?: "MOVIE" | "TV" | "ANIME";
  status?: WatchStatusType | null;
  onDatesChange?: (dates: { startedAt?: string | null; watchedAt?: string | null }) => void;
  className?: string;
}

interface DayFieldProps {
  id: string;
  label: string;
  /** What the buttons beside the field call it, e.g. "started date". */
  name: string;
  value: string | null;
  onSave: (day: string | null) => void;
  onProblem: (problem: string | null) => void;
}

/**
 * A field for a date. While it is being typed, the browser reports half a date as none, and a year
 * digit by digit, so what was typed is saved on Enter or on leaving the field. A day that is picked
 * from the calendar is saved at once.
 */
function DayField({ id, label, name, value, onSave, onProblem }: DayFieldProps) {
  const saved = value ? toDateInputValue(value) : "";
  const [draft, setDraft] = useState<string | null>(null);
  const isTyping = useRef(false);

  const save = (day: string) => {
    isTyping.current = false;
    setDraft(null);
    onProblem(null);
    if (day !== saved) onSave(day || null);
  };

  const finish = (field: HTMLInputElement) => {
    // A click in the field may have followed what was typed.
    if (!isTyping.current && draft === null && !field.validity.badInput) return;
    if (field.validity.badInput || (field.value && field.value < "1900")) {
      onProblem(
        field.validity.badInput
          ? "This date is not complete, so it was not saved."
          : "Check the year. This date was not saved.",
      );
      return;
    }
    save(field.value);
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-ink-muted text-[11px] font-medium">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="date"
          // Otherwise the year takes six digits.
          max="9999-12-31"
          value={draft ?? saved}
          onPointerDown={() => (isTyping.current = false)}
          onKeyDown={(event) => {
            if (event.key === "Enter") finish(event.currentTarget);
            else if (event.key !== "Tab") isTyping.current = true;
          }}
          onChange={(event) => {
            if (isTyping.current) setDraft(event.target.value);
            else save(event.target.value);
          }}
          onBlur={(event) => finish(event.currentTarget)}
          className="w-full h-8 px-2.5 rounded-lg bg-surface border border-divider text-xs text-ink-base tabular-nums focus:outline-none focus:ring-1 focus:ring-accent"
        />
        <button
          type="button"
          onClick={() => save(toDay(new Date()))}
          className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-divider text-[11px] font-medium text-ink-base shrink-0 transition-colors cursor-pointer"
          aria-label={`Set ${name} to today`}
        >
          Today
        </button>
        {value && (
          <button
            type="button"
            onClick={() => save("")}
            className="h-8 px-1.5 rounded-lg text-ink-muted hover:text-error shrink-0 transition-colors cursor-pointer"
            title={`Clear ${name}`}
            aria-label={`Clear ${name}`}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function DateTracker({
  startedAt: propStartedAt = null,
  watchedAt: propWatchedAt = null,
  titleExternalSource,
  titleExternalId,
  titleName,
  mediaType,
  onDatesChange,
  className,
}: DateTrackerProps) {
  const [prevStarted, setPrevStarted] = useState(propStartedAt);
  const [prevWatched, setPrevWatched] = useState(propWatchedAt);
  const [startedAt, setStartedAt] = useState<string | null>(propStartedAt);
  const [watchedAt, setWatchedAt] = useState<string | null>(propWatchedAt);
  const [isEditing, setIsEditing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { showToast } = useToast();

  // Sync state during render when props change externally (React 19 pattern)
  if (prevStarted !== propStartedAt || prevWatched !== propWatchedAt) {
    setPrevStarted(propStartedAt);
    setPrevWatched(propWatchedAt);
    setStartedAt(propStartedAt);
    setWatchedAt(propWatchedAt);
  }

  // Only the date that was changed is sent: the other one may be newer than this page.
  const saveDate = async (
    field: "startedAt" | "watchedAt",
    day: string | null,
    before = field === "startedAt" ? startedAt : watchedAt,
    canUndo = true,
  ) => {
    const show = field === "startedAt" ? setStartedAt : setWatchedAt;
    const other = field === "startedAt" ? { watchedAt } : { startedAt };
    show(day);
    setErrorMsg(null);
    onDatesChange?.({ ...other, [field]: day });
    if (!titleExternalSource || !titleExternalId) return;

    setPendingCount((count) => count + 1);
    let error: string | undefined;
    try {
      const result = await updateTitleDatesAction({
        titleExternalSource,
        titleExternalId,
        [field]: day,
        titleName,
        mediaType,
      });
      if (!result.success) error = result.error || "Failed to update dates";
    } catch (err) {
      error = describeActionError(err, "Could not save the date. Check your connection.");
    }
    setPendingCount((count) => count - 1);

    if (error) {
      show(before);
      onDatesChange?.({ ...other, [field]: before });
      setErrorMsg(error);
    } else if (field === "watchedAt" && before && canUndo) {
      showToast({
        type: "info",
        message: `Your first watch date has changed. It was ${formatDate(before)}.`,
        actionLabel: "Undo",
        onAction: () => saveDate("watchedAt", before, day, false),
      });
    }
  };

  const hasDates = Boolean(startedAt || watchedAt);

  return (
    <div className={cn("space-y-2 select-none", className)}>
      {/* Overview / Header row */}
      <div className="flex items-center justify-between text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-ink-muted flex items-center gap-1.5 font-medium">
            <Calendar className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
            Watch Dates:
          </span>

          {hasDates ? (
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              {startedAt && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/5 border border-divider text-ink-base">
                  <CalendarClock className="w-3 h-3 text-status-watching-text" aria-hidden="true" />
                  Started: <LocalDate date={startedAt} />
                </span>
              )}
              {watchedAt && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/5 border border-divider text-ink-base">
                  <CalendarCheck className="w-3 h-3 text-status-watched-text" aria-hidden="true" />
                  Finished: <LocalDate date={watchedAt} />
                </span>
              )}
            </div>
          ) : (
            <span className="text-ink-muted italic text-[11px]">No dates logged</span>
          )}

          {pendingCount > 0 && (
            <Loader2 className="w-3 h-3 text-accent animate-spin" aria-hidden="true" />
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsEditing((prev) => !prev)}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-accent hover:underline cursor-pointer"
          aria-expanded={isEditing}
          aria-label={isEditing ? "Close date editor" : "Edit watch dates"}
        >
          {isEditing ? (
            <>
              Hide <ChevronUp className="w-3 h-3" aria-hidden="true" />
            </>
          ) : (
            <>
              {hasDates ? "Edit dates" : "+ Add dates"}{" "}
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      {/* Expandable Date Inputs Panel */}
      {isEditing && (
        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-divider space-y-3 animate-in fade-in duration-150">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <DayField
              id="started-at-input"
              label="Started Watching"
              name="started date"
              value={startedAt}
              onSave={(day) => saveDate("startedAt", day)}
              onProblem={setErrorMsg}
            />
            <DayField
              id="watched-at-input"
              label="Completed / Finished"
              name="finished date"
              value={watchedAt}
              onSave={(day) => saveDate("watchedAt", day)}
              onProblem={setErrorMsg}
            />
          </div>

          {errorMsg && (
            <p className="text-[11px] text-error font-medium" role="alert">
              {errorMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
