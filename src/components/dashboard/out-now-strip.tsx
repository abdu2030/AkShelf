"use client";

import React, { useEffect, useOptimistic, useRef, useTransition, ViewTransition } from "react";
import Link from "next/link";
import { ArrowRight, Check, Radio } from "lucide-react";
import { toggleEpisodeProgressAction, undoProgressAction } from "@/actions/tracking";
import { CalendarPoster } from "@/components/calendar/calendar-row";
import { describePastDay } from "@/components/calendar/describe";
import { useToast } from "@/components/ui/toast";
import type { OutNowItem } from "@/lib/releases/out-now";
import { describeActionError, describeProblem } from "@/lib/utils/action-error";
import { cn } from "@/lib/utils/cn";
import { formatEpisodePosition } from "@/lib/utils/format";
import type { ProgressChange } from "@/lib/validation/tracking";

const failed = (thrown: unknown) => ({
  success: false,
  error: describeActionError(thrown, ""),
  status: undefined,
  change: undefined,
});

const titleOf = ({ externalSource, externalId }: OutNowItem) => ({
  titleExternalSource: externalSource,
  titleExternalId: externalId,
});

const describeCount = (count: number | null) => {
  if (count === null) return "More episodes out";
  return count === 1 ? "1 episode out" : `${count} episodes out`;
};

function OutNowCard({
  item,
  today,
  isMarked,
  onWatched,
}: {
  item: OutNowItem;
  today: string;
  isMarked: boolean;
  onWatched: () => void;
}) {
  const position = formatEpisodePosition(item.season, item.episode);
  return (
    <li className="out-now-card panel group" data-fx="glow">
      <CalendarPoster entry={item} className="block h-[84px] w-14 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Link
          href={`/title/db-${item.id}?season=${item.season}&type=${item.type}`}
          transitionTypes={["nav-forward"]}
          className="out-now-link line-clamp-2 text-sm font-semibold leading-snug text-ink transition-colors group-hover:text-accent"
        >
          {item.title}
        </Link>
        {/* The key lets the next episode rise into its place */}
        <p key={position} className="out-now-episode flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className="font-semibold tabular-nums text-accent">{position}</span>
          {item.airedOn && (
            <time dateTime={item.airedOn} className="text-ink-soft">
              {describePastDay(item.airedOn, today)}
            </time>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
          <span className="whitespace-nowrap">{describeCount(item.count)}</span>
          {item.isNew && (
            <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
              New
            </span>
          )}
        </p>
      </div>
      {/* Not disabled while it is saved, because the focus would be lost */}
      <button
        type="button"
        aria-label={`Mark ${position} of ${item.title} as watched`}
        aria-disabled={isMarked}
        data-marked={isMarked}
        onClick={onWatched}
        className="out-now-button"
      >
        <Check className="h-5 w-5 stroke-[2.5]" aria-hidden="true" />
      </button>
    </li>
  );
}

/** What is out of the series that the owner is watching, each with a button for the next episode. */
export function OutNowStrip({ items, today }: { items: OutNowItem[]; today: string }) {
  const [marked, mark] = useOptimistic<string[], string>([], (ids, id) => [...ids, id]);
  const [, startTransition] = useTransition();
  const { showToast, dismissToast } = useToast();
  const toastId = useRef("");

  const showError = (what: string, reason: string | undefined, retry: () => void) => {
    toastId.current = showToast({
      type: "error",
      message: describeProblem(what, reason),
      actionLabel: "Try again",
      onAction: retry,
    });
  };

  const undo = (item: OutNowItem, change: ProgressChange) =>
    startTransition(async () => {
      const result = await undoProgressAction({ ...titleOf(item), change }).catch(failed);
      if (!result.success) showError("Could not undo", result.error, () => undo(item, change));
    });

  const markWatched = (item: OutNowItem) => {
    // An undo of an earlier change would mix with this one.
    dismissToast(toastId.current);
    startTransition(async () => {
      mark(item.id);
      const { success, error, status, change } = await toggleEpisodeProgressAction({
        ...titleOf(item),
        titleName: item.title,
        mediaType: item.type,
        seasonNumber: item.season,
        episodeNumber: item.episode,
        watched: true,
      }).catch(failed);
      if (!success) {
        showError("Could not save", error, () => markWatched(item));
        return;
      }
      const isCompleted = status === "WATCHED";
      const position = formatEpisodePosition(item.season, item.episode);
      dismissToast(toastId.current);
      toastId.current = showToast({
        type: "success",
        message: `${isCompleted ? "Completed" : "Watched"} ${item.title}${isCompleted ? ". Watched" : ""} ${position}.`,
        actionLabel: change && "Undo",
        onAction: change && (() => undo(item, change)),
      });
    });
  };

  // A card goes away with its last episode. Whoever uses the keyboard goes on with the card beside it.
  const list = useRef<HTMLUListElement>(null);
  const focused = useRef(-1);
  useEffect(() => {
    const index = focused.current;
    focused.current = -1;
    if (index < 0 || document.activeElement !== document.body) return;
    const buttons = list.current?.querySelectorAll<HTMLElement>(".out-now-button") ?? [];
    buttons[Math.min(index, buttons.length - 1)]?.focus();
  }, [items]);

  if (items.length === 0) return null;
  return (
    <section aria-labelledby="out-now" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Radio className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2
            id="out-now"
            className="whitespace-nowrap font-display text-lg font-bold tracking-tight text-ink sm:text-xl"
          >
            Out now
          </h2>
          <span className="hidden rounded-full border border-divider bg-white/5 px-2 py-0.5 text-xs font-semibold text-ink-muted sm:inline">
            {items.length} series
          </span>
        </div>
        <Link
          href="/calendar"
          className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-sm text-xs font-semibold text-accent transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Calendar
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <ul ref={list} className={cn("out-now-rail", items.length > 1 && "out-now-rail-many")}>
        {items.map((item, index) => (
          <ViewTransition
            key={item.id}
            update="card-shift"
            enter="card-in"
            exit="card-out"
            default="none"
          >
            <OutNowCard
              item={item}
              today={today}
              isMarked={marked.includes(item.id)}
              onWatched={() => {
                if (marked.includes(item.id)) return;
                focused.current = index;
                markWatched(item);
              }}
            />
          </ViewTransition>
        ))}
      </ul>
    </section>
  );
}
