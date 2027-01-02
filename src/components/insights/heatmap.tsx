"use client";

import React, { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { nameDay, nameViewings } from "@/lib/insights/describe";
import {
  isIn,
  levelOf,
  monthsOver,
  moveInHeatmap,
  spanOf,
  steps,
  weeksIn,
  type Span,
} from "@/lib/insights/heatmap";
import { yearOf, type DayCounts } from "@/lib/insights/statistics";
import { isRealDay } from "@/lib/releases/month";
import { cn } from "@/lib/utils/cn";
import { plural } from "@/lib/utils/format";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const hrefOf = (day: string) => `/history?day=${day}`;
const describe = (counts?: [number, number]) =>
  (counts && nameViewings(...counts)) || "nothing watched";

/** A row for each weekday and a column for each week. Only the chosen day is reached with Tab. */
const Days = memo(function Days({
  days,
  span,
  lastDay,
  today,
  chosen,
}: {
  days: DayCounts;
  span: Span;
  /** Those after it have not come yet */
  lastDay: string;
  today: string;
  chosen: string;
}) {
  const weeks = weeksIn(span);
  return (
    <>
      <thead>
        <tr>
          <td />
          {monthsOver(weeks).map(({ month, weeks: count }) => (
            <th
              key={month}
              scope="colgroup"
              colSpan={count}
              aria-label={longMonth.format(new Date(month))}
            >
              {/* There is no room for it above one or two weeks */}
              {count > 2 && shortMonth.format(new Date(month))}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weekdays.map((weekday, row) => (
          <tr key={weekday}>
            <th scope="row" aria-label={weekday}>
              {row % 2 === 1 && weekday.slice(0, 3)}
            </th>
            {weeks.map((week, column) => {
              const day = week[row];
              if (day === null) return <td key={column} />;
              if (day > lastDay) {
                return (
                  <td key={column}>
                    <span className="heat-day" />
                  </td>
                );
              }
              const counts = days[day];
              const props = {
                className: "heat-day",
                tabIndex: day === chosen ? 0 : -1,
                "data-day": day,
                "data-level": levelOf(counts ? counts[0] + counts[1] : 0),
                "aria-label": `${nameDay(day)}: ${describe(counts)}`,
                "aria-current": day === today ? ("date" as const) : undefined,
              };
              return (
                <td
                  key={column}
                  role="gridcell"
                  aria-selected={day === chosen}
                  style={{ "--column": column } as React.CSSProperties}
                >
                  {counts ? (
                    <Link href={hrefOf(day)} prefetch={false} {...props} />
                  ) : (
                    <button type="button" {...props} />
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </>
  );
});

function Legend() {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
      <span className="w-full sm:w-auto">Films and episodes in a day:</span>
      {steps.map(({ name }, index) => (
        <span key={name} className="inline-flex items-center gap-1.5 tabular-nums">
          <span className="heat-day heat-day-key" data-level={index + 1} aria-hidden="true" />
          {name}
        </span>
      ))}
    </p>
  );
}

export interface HeatmapProps {
  days: DayCounts;
  /** Null for the twelve months until today */
  year: number | null;
  today: string;
  /** From the address, so it can be anything */
  startDay: string | null;
  onChoose: (day: string) => void;
}

/**
 * A square for every day, the larger and stronger the more was watched. A day leads to what was
 * watched then. On a touch screen the squares are smaller than a finger, so the first tap only
 * chooses, and there are buttons for the same below.
 */
export function Heatmap({ days, year, today, startDay, onChoose }: HeatmapProps) {
  const [chosen, setChosen] = useState<{ day?: string; focus?: boolean }>({});
  const [hovered, setHovered] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef("");

  const { from, to } = spanOf(year, today);
  const watched = Object.keys(days)
    .filter((day) => isIn({ from, to }, day))
    .sort();
  const latest = watched.at(-1);
  const isNow = year === null || year === yearOf(today);
  // After a journey to the west, something was watched tomorrow.
  const lastDay = isNow ? (latest && latest > today ? latest : today) : to;
  const open = { from, to: lastDay };
  const isStart = startDay && isRealDay(startDay) && isIn(open, startDay);
  const day = chosen.day ?? (isStart ? startDay : (latest ?? lastDay));
  const earlier = watched.findLast((other) => other < day);
  const later = watched.find((other) => other > day);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const square = scroller?.querySelector<HTMLElement>('[tabindex="0"]');
    if (!scroller || !square) return;
    if (chosen.focus) square.focus({ preventScroll: true });
    const space = scroller.getBoundingClientRect();
    const { left, right, width } = square.getBoundingClientRect();
    if (left < space.left || right > space.right) {
      scroller.scrollBy({ left: left - space.left - (space.width - width) / 2 });
    }
  }, [chosen]);

  const choose = (next: string, focus = false) => {
    setChosen({ day: next, focus });
    onChoose(next);
  };
  const step = (next?: string) => {
    if (!next) return;
    choose(next);
    setMessage(`${nameDay(next)}: ${describe(days[next])}`);
  };

  const dayAt = ({ target }: React.SyntheticEvent) =>
    (target as Element).closest<HTMLElement>("[data-day]")?.dataset.day ?? null;
  const onClickCapture = (event: React.MouseEvent) => {
    const next = dayAt(event);
    if (!next) return;
    // Keeps the link from leaving the page
    if (pointerRef.current === "touch" && next !== day) event.preventDefault();
    choose(next);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    pointerRef.current = "";
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = moveInHeatmap(event.key, day, open);
    if (!next) return;
    event.preventDefault();
    choose(next, true);
  };

  const shown = hovered ?? day;
  const period = year === null ? "in the last twelve months" : `in ${year}`;
  return (
    <section aria-labelledby="activity" data-fx="glow" className="panel min-w-0 p-5 sm:p-6">
      <div className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 id="activity" className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
          <CalendarDays className="h-4 w-4 text-accent" aria-hidden="true" />
          Activity
        </h2>
        <p className="text-sm text-ink-muted">
          {watched.length > 0
            ? `You watched something on ${plural(watched.length, "day")} ${period}.`
            : `Nothing watched ${period}.`}
        </p>
      </div>

      <div ref={scrollerRef} className="heat-scroller">
        <table
          role="grid"
          aria-labelledby="activity"
          aria-describedby="activity-keys"
          className="heat-grid"
          onPointerDownCapture={(event) => {
            pointerRef.current = event.pointerType;
          }}
          onPointerOver={(event) => {
            if (event.pointerType === "mouse") setHovered(dayAt(event));
          }}
          onPointerLeave={() => setHovered(null)}
          onClickCapture={onClickCapture}
          onKeyDown={onKeyDown}
        >
          <Days days={days} span={{ from, to }} lastDay={lastDay} today={today} chosen={day} />
        </table>
      </div>
      <p id="activity-keys" className="sr-only">
        The arrow keys move from day to day. Enter shows what you watched.
      </p>
      <p role="status" className="sr-only">
        {message}
      </p>

      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex w-full min-w-0 flex-wrap items-center gap-1 sm:w-auto sm:flex-nowrap">
          <IconButton
            aria-label="Earlier day on which you watched something"
            aria-disabled={!earlier}
            className="-ml-3 shrink-0 aria-disabled:opacity-40"
            onClick={() => step(earlier)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            aria-label="Later day on which you watched something"
            aria-disabled={!later}
            className="shrink-0 aria-disabled:opacity-40"
            onClick={() => step(later)}
          >
            <ChevronRight />
          </IconButton>
          {/* On a phone it has a line of its own */}
          <p className="order-first mb-1 basis-full sm:order-none sm:mb-0 sm:ml-1 sm:w-72 sm:flex-none">
            <time dateTime={shown} className="block text-sm font-semibold text-ink">
              {nameDay(shown)}
            </time>
            <span className="block text-sm text-ink-muted first-letter:uppercase">
              {describe(days[shown])}
            </span>
          </p>
          <Link
            href={hrefOf(shown)}
            prefetch={false}
            aria-label={`Show ${nameDay(shown)}`}
            className={cn(
              buttonVariants({ variant: "secondary" }),
              "ml-auto shrink-0 sm:ml-0",
              !days[shown] && "invisible",
            )}
          >
            Show
          </Link>
        </div>
        <Legend />
      </div>
    </section>
  );
}
