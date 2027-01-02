"use client";

import React, { useOptimistic, useRef, useTransition, ViewTransition } from "react";
import Link from "next/link";
import { CalendarPlus, Play } from "lucide-react";
import { skipSeasonAction } from "@/actions/new-seasons";
import { undoProgressAction, updateTitleStatusAction } from "@/actions/tracking";
import { CalendarPoster } from "@/components/calendar/calendar-row";
import { describePastDay } from "@/components/calendar/describe";
import { ArchiveImage } from "@/components/ui/archive-image";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { NewSeason } from "@/lib/releases/new-seasons";
import { describeProblem } from "@/lib/utils/action-error";
import { cn } from "@/lib/utils/cn";
import type { ProgressChange } from "@/lib/validation/tracking";
import { failed, titleOf, useNeighbourFocus } from "./card-rail";

/** AniList has a title of its own for every season, so its season numbers say nothing. */
const hasSeasons = (item: NewSeason) => item.externalSource === "tmdb";

function describeNews(item: NewSeason) {
  if (!hasSeasons(item)) return "There is more to watch";
  return item.episodesOut === null
    ? `More of season ${item.season} is out`
    : `Season ${item.season} has started`;
}

function NewSeasonCard({
  item,
  today,
  isAnswered,
  onResume,
  onSkip,
}: {
  item: NewSeason;
  today: string;
  isAnswered: boolean;
  onResume: () => void;
  onSkip: () => void;
}) {
  const { episodesOut, newestOn, finishedOn } = item;
  return (
    <li className="new-season-card panel group" data-fx="glow" data-answered={isAnswered}>
      {item.backdropUrl && (
        <div className="new-season-backdrop">
          <ArchiveImage
            src={item.backdropUrl}
            alt=""
            decorative
            sizes="420px"
            className="ken-burns object-cover"
          />
        </div>
      )}
      <CalendarPoster entry={item} className="block h-[108px] w-[72px] rounded-lg" sizes="72px" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Link
          href={`/title/db-${item.id}?season=${item.season}&type=${item.type}`}
          transitionTypes={["nav-forward"]}
          className="out-now-link line-clamp-2 text-sm font-semibold leading-snug text-ink transition-colors group-hover:text-accent"
        >
          {item.title}
        </Link>
        <p className="text-xs font-semibold text-accent">{describeNews(item)}</p>
        <p className="text-xs leading-relaxed text-ink-soft">
          {episodesOut !== null && `${episodesOut} episode${episodesOut === 1 ? "" : "s"} out · `}
          <time dateTime={newestOn}>{describePastDay(newestOn, today)}</time>
          {finishedOn && (
            <span className="block text-ink-muted">
              You finished it{" "}
              <time dateTime={finishedOn}>{describeFinished(finishedOn, today)}</time>
            </span>
          )}
        </p>
        {/* Not disabled while it is saved, because the focus would be lost */}
        <div className="flex flex-wrap gap-2 pt-1.5">
          <Button
            size="small"
            className="new-season-resume gap-1.5"
            aria-label={`Resume ${item.title}`}
            aria-disabled={isAnswered}
            onClick={onResume}
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            Resume
          </Button>
          <Button
            size="small"
            variant="secondary"
            aria-label={`Skip ${describeSkipped(item)}`}
            aria-disabled={isAnswered}
            onClick={onSkip}
          >
            Skip
          </Button>
        </div>
      </div>
    </li>
  );
}

const describeSkipped = (item: NewSeason) =>
  `${hasSeasons(item) ? `season ${item.season}` : "the new episodes"} of ${item.title}`;

/** "yesterday", "3 days ago" or "on Mar 4" */
function describeFinished(day: string, today: string) {
  const text = describePastDay(day, today);
  return /^[YT]|ago$/.test(text) ? text.toLowerCase() : `on ${text}`;
}

interface Answer {
  success: boolean;
  error?: string;
  change?: ProgressChange;
}

/**
 * The finished series that go on. Each can be moved back to Watching, or its season skipped. Until
 * the owner chooses, nothing changes.
 */
export function NewSeasons({ items, today }: { items: NewSeason[]; today: string }) {
  const [answered, markAnswered] = useOptimistic<string[], string>([], (ids, id) => [...ids, id]);
  const [, startTransition] = useTransition();
  const { showToast, dismissToast } = useToast();
  const toastId = useRef("");
  const { listRef, focusedRef } = useNeighbourFocus(items, ".new-season-resume");

  const showError = (what: string, reason: string | undefined, retry: () => void) => {
    toastId.current = showToast({
      type: "error",
      message: describeProblem(what, reason),
      actionLabel: "Try again",
      onAction: retry,
    });
  };

  const undo = (takeBack: () => Promise<Answer>) =>
    startTransition(async () => {
      const { success, error } = await takeBack().catch(failed);
      if (!success) showError("Could not undo", error, () => undo(takeBack));
    });

  const answer = (
    item: NewSeason,
    message: string,
    send: () => Promise<Answer>,
    takeBack: (change?: ProgressChange) => Promise<Answer>,
  ) => {
    dismissToast(toastId.current);
    startTransition(async () => {
      markAnswered(item.id);
      const { success, error, change } = await send().catch(failed);
      if (!success) {
        showError("Could not save", error, () => answer(item, message, send, takeBack));
        return;
      }
      toastId.current = showToast({
        type: "success",
        message,
        actionLabel: "Undo",
        onAction: () => undo(() => takeBack(change)),
      });
    });
  };

  const resume = (item: NewSeason) =>
    answer(
      item,
      `${item.title} is back in Watching.`,
      () =>
        updateTitleStatusAction({
          ...titleOf(item),
          titleName: item.title,
          mediaType: item.type,
          status: "WATCHING",
        }),
      (change) => undoProgressAction({ ...titleOf(item), change: change! }),
    );

  const skip = (item: NewSeason) =>
    answer(
      item,
      hasSeasons(item)
        ? `Skipped ${describeSkipped(item)}.`
        : `You will not be asked about ${item.title} again.`,
      () => skipSeasonAction({ titleId: item.id, season: item.season }),
      () => skipSeasonAction({ titleId: item.id, season: null }),
    );

  const choose = (item: NewSeason, index: number, action: (item: NewSeason) => void) => {
    if (answered.includes(item.id)) return;
    focusedRef.current = index;
    action(item);
  };

  if (items.length === 0) return null;
  return (
    <section aria-labelledby="new-seasons" className="space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
          <CalendarPlus className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2
            id="new-seasons"
            className="font-display text-lg font-bold tracking-tight text-ink sm:text-xl"
          >
            Back with new episodes
          </h2>
          <p className="text-xs text-ink-muted">Series you finished. Do you want to go on?</p>
        </div>
      </div>

      <ul ref={listRef} className={cn("out-now-rail", items.length > 1 && "out-now-rail-many")}>
        {items.map((item, index) => (
          <ViewTransition
            key={item.id}
            update="card-shift"
            enter="card-in"
            exit="card-out"
            default="none"
          >
            <NewSeasonCard
              item={item}
              today={today}
              isAnswered={answered.includes(item.id)}
              onResume={() => choose(item, index, resume)}
              onSkip={() => choose(item, index, skip)}
            />
          </ViewTransition>
        ))}
      </ul>
    </section>
  );
}
