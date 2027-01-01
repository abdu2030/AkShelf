"use client";

import React, { startTransition, useId, useOptimistic, useRef, useState } from "react";
import { Check, Plus, Repeat, Star, X } from "lucide-react";
import { logRewatchAction, removeRewatchAction } from "@/actions/rewatches";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { describeActionError } from "@/lib/utils/action-error";
import { cn } from "@/lib/utils/cn";
import { formatDay, toDay } from "@/lib/utils/format";
import { useIsClient } from "@/lib/utils/use-is-client";
import type { WatchedTitle } from "@/lib/validation/watches";
import { describeGap, sortRewatches, type Rewatch } from "@/lib/watches/watch";

export interface ViewingTimelineProps extends WatchedTitle {
  titleName: string;
  /** Whether there is a first watch. Its date may not be known. */
  hasFirstWatch: boolean;
  firstWatchedAt: string | null;
  rewatches: Rewatch[];
}

type Change = { type: "add" | "remove"; rewatch: Rewatch };

const reveal = (item: HTMLElement | null) =>
  item?.parentElement?.scrollTo({ left: item.offsetLeft - 48, behavior: "smooth" });

const applyChange = (rewatches: Rewatch[], { type, rewatch }: Change) =>
  type === "add"
    ? sortRewatches([...rewatches, rewatch])
    : rewatches.filter(({ id }) => id !== rewatch.id);

const fieldClass = cn(
  "h-11 rounded-lg border border-divider bg-surface px-3 text-base tabular-nums text-ink sm:h-10 sm:text-sm",
  "focus:outline-none focus:ring-2 focus:ring-accent",
);

/** Every time a title was watched, and a form to log another one. Changes show at once. */
export function ViewingTimeline({
  source,
  id,
  titleName,
  hasFirstWatch,
  firstWatchedAt,
  rewatches: savedRewatches,
}: ViewingTimelineProps) {
  const [rewatches, showChange] = useOptimistic(savedRewatches, applyChange);
  const [isOpen, setIsOpen] = useState(false);
  const [day, setDay] = useState("");
  const [rating, setRating] = useState("");
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const [newest, setNewest] = useState<string | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const baseId = useId();
  const { showToast } = useToast();
  // The server does not know which day it is for the reader.
  const isClient = useIsClient();
  const firstDay =
    firstWatchedAt && (isClient ? toDay(firstWatchedAt) : firstWatchedAt.slice(0, 10));

  if (!hasFirstWatch && rewatches.length === 0) return null;

  const total = rewatches.length + (hasFirstWatch ? 1 : 0);
  const viewings = [
    ...(hasFirstWatch ? [{ id: "first", day: firstDay, rating: null }] : []),
    ...rewatches,
  ];

  const open = () => {
    setDay(toDay(new Date()));
    setRating("");
    setProblem("");
    setMessage("");
    setIsOpen(true);
  };

  const close = () => {
    setIsOpen(false);
    openerRef.current?.focus();
  };

  /** @returns what went wrong, if anything did. */
  const save = async (change: Change): Promise<string | undefined> => {
    const { rewatch } = change;
    try {
      const title = { source, id, rewatchId: rewatch.id };
      const result =
        change.type === "add"
          ? await logRewatchAction({ ...title, day: rewatch.day, rating: rewatch.rating })
          : await removeRewatchAction(title);
      return result.success ? undefined : result.error;
    } catch (thrown) {
      return describeActionError(
        thrown,
        "Could not save the rewatch. Check your connection and try again.",
      );
    }
  };

  const log = (rewatch: Rewatch, onError: (error: string) => void) => {
    setNewest(rewatch.id);
    startTransition(async () => {
      const change = { type: "add", rewatch } as const;
      showChange(change);
      const error = await save(change);
      if (error) onError(error);
    });
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const field = (name: string) =>
      event.currentTarget.elements.namedItem(name) as HTMLInputElement;
    const score = rating === "" ? null : Number(rating);

    const refuse = (name: string, text: string) => {
      setProblem(text);
      field(name).focus();
    };
    if (field("day").validity.badInput) return refuse("day", "This date is not complete.");
    if (day > toDay(new Date())) return refuse("day", "A rewatch cannot be in the future.");
    if (day && day < (firstDay ?? "1900")) {
      return refuse(
        "day",
        firstDay
          ? `This is before your first watch on ${formatDay(firstDay)}. If that date is wrong, change it under “Edit dates” first.`
          : "Check the year.",
      );
    }
    if (field("rating").validity.badInput || (score !== null && !(score >= 1 && score <= 10))) {
      return refuse("rating", "A rating is from 1 to 10.");
    }

    close();
    setMessage("Rewatch logged.");
    log({ id: crypto.randomUUID(), day: day || null, rating: score }, (error) => {
      // What was typed is still there.
      setMessage("");
      setProblem(error);
      setIsOpen(true);
    });
  };

  const remove = (rewatch: Rewatch, event: React.MouseEvent<HTMLButtonElement>) => {
    // The button is about to go. With a keyboard, the next one takes over the focus.
    if (event.detail === 0) {
      const item = event.currentTarget.closest("li");
      const next = [item?.nextElementSibling, item?.previousElementSibling]
        .map((other) => other?.querySelector("button"))
        .find(Boolean);
      (next ?? openerRef.current)?.focus();
    }
    startTransition(async () => {
      const change = { type: "remove", rewatch } as const;
      showChange(change);
      const error = await save(change);
      if (error) {
        showToast({ type: "error", message: error });
        return;
      }
      showToast({
        type: "success",
        message: "Rewatch removed.",
        actionLabel: "Undo",
        onAction: () => log(rewatch, (message) => showToast({ type: "error", message })),
      });
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <h3 className="flex items-center gap-1.5 font-medium text-ink-muted">
          <Repeat className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          {total === 1 ? "Watched once" : `Watched ${total} times`}
        </h3>
        {hasFirstWatch && (
          <button
            ref={openerRef}
            type="button"
            aria-expanded={isOpen}
            aria-controls={isOpen ? `${baseId}-form` : undefined}
            onClick={isOpen ? close : open}
            className="relative inline-flex cursor-pointer items-center gap-1 rounded-sm font-semibold text-accent before:absolute before:-inset-x-2 before:-inset-y-3.5 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Log a rewatch
          </button>
        )}
      </div>

      {isOpen && (
        <form
          id={`${baseId}-form`}
          noValidate
          onSubmit={submit}
          onKeyDown={(event) => event.key === "Escape" && close()}
          aria-label={`Log a rewatch of ${titleName}`}
          className="rewatch-form flex flex-wrap items-end gap-x-4 gap-y-3 rounded-xl border border-divider bg-white/[0.03] p-4"
        >
          <label className="grid gap-1.5 text-xs font-medium text-ink-muted">
            Date
            <input
              type="date"
              name="day"
              value={day}
              min={firstDay ?? "1900-01-01"}
              max={toDay(new Date())}
              autoFocus
              aria-describedby={`${baseId}-hint`}
              onChange={(event) => setDay(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-ink-muted">
            Rating this time, optional
            <span className="flex items-center gap-2">
              <input
                type="number"
                name="rating"
                value={rating}
                min="1"
                max="10"
                step="0.1"
                inputMode="decimal"
                placeholder="8.5"
                aria-describedby={`${baseId}-hint`}
                onChange={(event) => setRating(event.target.value)}
                className={cn(fieldClass, "w-20 placeholder:text-ink-muted")}
              />
              / 10
            </span>
          </label>
          <div className="flex items-center gap-2">
            <Button type="submit" className="sm:h-10 sm:min-h-10">
              Save rewatch
            </Button>
            <Button type="button" variant="ghost" onClick={close} className="sm:h-10 sm:min-h-10">
              Cancel
            </Button>
          </div>
          <p
            id={`${baseId}-hint`}
            role={problem ? "alert" : undefined}
            className={cn("w-full text-xs", problem ? "text-error" : "text-ink-muted")}
          >
            {problem || "Clear the date if you do not know the day."}
          </p>
        </form>
      )}

      {rewatches.length > 0 && (
        <ol role="list" aria-label={`When you watched ${titleName}`} className="viewings">
          {viewings.map((viewing, index) => {
            const isFirst = viewing.id === "first";
            const before = viewings[index - 1]?.day;
            const date = viewing.day ? formatDay(viewing.day) : "Date unknown";
            return (
              <li
                key={viewing.id}
                ref={viewing.id === newest ? reveal : undefined}
                data-first={isFirst || undefined}
                style={{ "--i": Math.min(index, 8) } as React.CSSProperties}
                className="viewing"
              >
                <span className="viewing-dot" aria-hidden="true">
                  {isFirst && <Check className="h-2.5 w-2.5" strokeWidth={4} />}
                </span>
                {before && viewing.day && (
                  <span className="viewing-gap">{describeGap(before, viewing.day)}</span>
                )}
                <span className="block text-sm font-semibold tabular-nums text-ink">{date}</span>
                <span className="flex h-7 items-center gap-2 text-xs text-ink-muted">
                  {isFirst ? "First watch" : "Rewatch"}
                  {viewing.rating !== null && (
                    <span className="inline-flex items-center gap-0.5 font-bold text-accent">
                      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                      {viewing.rating}
                      <span className="sr-only"> out of 10</span>
                    </span>
                  )}
                  {!isFirst && (
                    <button
                      type="button"
                      aria-label={`Remove the rewatch: ${date}`}
                      onClick={(event) => remove(viewing, event)}
                      className="viewing-remove"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <p role="status" className="sr-only">
        {message}
      </p>
    </div>
  );
}
