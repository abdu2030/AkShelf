"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { CalendarDay, CalendarEntry } from "@/lib/releases/calendar";
import { addMonths, isRealDay, monthOf, moveByKey, weeksOf } from "@/lib/releases/month";
import { cn } from "@/lib/utils/cn";
import { CalendarPoster, CalendarRow } from "./calendar-row";
import { describeDay, writeDay, writeMonth } from "./describe";

/** As many posters as fit into a day. On a phone that is one. */
const POSTERS = 3;

// Any week will do: 2023 began on a Sunday.
const weekdays = Array.from({ length: 7 }, (_, index) => `2023-01-0${index + 1}`);

const labelOf = (day: string, entries: CalendarEntry[]) => {
  const date = writeDay(day, { weekday: "long", month: "long", day: "numeric" });
  const titles = entries.map((entry) => entry.title).join(", ");
  return titles ? `${date}: ${titles}` : date;
};

function DayContent({
  day,
  today,
  entries,
}: {
  day: string;
  today: string;
  entries: CalendarEntry[];
}) {
  const hidden = entries.length - POSTERS;
  return (
    <>
      <span className={cn("month-number", day === today && "month-number-today")}>
        {Number(day.slice(8))}
      </span>
      {entries.length > 0 && (
        <span className="month-posters">
          {entries.slice(0, POSTERS).map((entry, index) => (
            <CalendarPoster
              key={entry.id}
              entry={entry}
              className={cn("month-poster", index === 0 ? "block" : "hidden md:block")}
            />
          ))}
        </span>
      )}
      {entries.length > 1 && <span className="month-more md:hidden">+{entries.length - 1}</span>}
      {hidden > 0 && <span className="month-more hidden md:block">+{hidden}</span>}
    </>
  );
}

interface Chosen {
  /** Nothing until the owner chooses a day, because today can change with the time zone. */
  day?: string;
  direction?: "next" | "previous";
  /** What to show after the change: the day that has the focus now, or its releases. */
  reveal?: "day" | "releases";
}

/**
 * A month as a grid, with the releases of the chosen day beside or below it. It starts with the month
 * of today, because the calendar is about what is still to come.
 */
export function MonthView({
  days,
  today,
  startDay,
  onChoose,
}: {
  days: CalendarDay[];
  today: string;
  /** From the address, so it can be anything */
  startDay: string | null;
  onChoose: (day: string) => void;
}) {
  const firstMonth = monthOf(today);
  const lastMonth = monthOf(days.at(-1)?.day ?? today);
  const isListed = (month: string) => month >= firstMonth && month <= lastMonth;
  const firstReleaseIn = (month: string) => days.find(({ day }) => monthOf(day) === month)?.day;
  const startOf = (month: string) =>
    month === firstMonth ? today : (firstReleaseIn(month) ?? `${month}-01`);

  const [chosen, setChosen] = useState<Chosen>({});
  const hasStart = startDay && isRealDay(startDay) && isListed(monthOf(startDay));
  const day = chosen.day ?? (hasStart ? startDay : today);
  const month = monthOf(day);
  const entriesOf = new Map(days.map((other) => [other.day, other.entries]));

  const grid = useRef<HTMLTableElement>(null);
  const releases = useRef<HTMLElement>(null);
  useEffect(() => {
    if (chosen.reveal === "day") {
      grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    } else if (chosen.reveal === "releases") {
      releases.current?.scrollIntoView({ block: "nearest" });
    }
  }, [chosen]);

  const choose = (next: string, reveal?: Chosen["reveal"]) => {
    const nextMonth = monthOf(next);
    if (!isListed(nextMonth)) return;
    setChosen({
      day: next,
      direction: nextMonth === month ? chosen.direction : nextMonth > month ? "next" : "previous",
      reveal,
    });
    onChoose(next);
  };

  const turnPage = (count: number) => {
    const next = monthOf(addMonths(day, count));
    if (isListed(next)) choose(startOf(next));
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = moveByKey(event.key, day);
    if (!next) return;
    event.preventDefault();
    choose(next, "day");
  };

  const entries = entriesOf.get(day) ?? [];
  const { heading, detail } = describeDay(day, today);
  const nextRelease = firstReleaseIn(month) ? undefined : days.find((other) => other.day > day);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <div className="mb-4 flex items-center gap-1">
          <h2
            id="month-name"
            aria-live="polite"
            className="mr-auto text-xl font-semibold tracking-tight text-ink"
          >
            {writeMonth(month)}
          </h2>
          {/* This button and the one below go away, so the focus has to go to the day */}
          {month !== firstMonth && (
            <Button variant="ghost" onClick={() => choose(today, "day")}>
              Today
            </Button>
          )}
          {/* Not disabled at the ends, because the focus would be lost */}
          <IconButton
            aria-label="Previous month"
            aria-disabled={month === firstMonth}
            className="aria-disabled:opacity-40"
            onClick={() => turnPage(-1)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            aria-label="Next month"
            aria-disabled={month === lastMonth}
            className="aria-disabled:opacity-40"
            onClick={() => turnPage(1)}
          >
            <ChevronRight />
          </IconButton>
        </div>

        {/* The key starts the animation again for every month */}
        <table
          key={month}
          ref={grid}
          role="grid"
          aria-labelledby="month-name"
          data-direction={chosen.direction}
          onKeyDown={onKeyDown}
          className="month-grid"
        >
          <thead>
            <tr>
              {weekdays.map((weekday) => (
                <th key={weekday} scope="col" aria-label={writeDay(weekday, { weekday: "long" })}>
                  <span className="sm:hidden">{writeDay(weekday, { weekday: "narrow" })}</span>
                  <span className="hidden sm:inline">
                    {writeDay(weekday, { weekday: "short" })}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week, row) => (
              <tr key={row}>
                {week.map((other, column) =>
                  other === null ? (
                    <td key={column} />
                  ) : (
                    <td
                      key={column}
                      role="gridcell"
                      aria-selected={other === day}
                      style={{ "--column": column, "--row": row } as React.CSSProperties}
                    >
                      <button
                        type="button"
                        tabIndex={other === day ? 0 : -1}
                        aria-label={labelOf(other, entriesOf.get(other) ?? [])}
                        aria-current={other === today ? "date" : undefined}
                        onClick={() => choose(other, "releases")}
                        className={cn("month-day group", other < today && "month-day-past")}
                      >
                        <DayContent
                          day={other}
                          today={today}
                          entries={entriesOf.get(other) ?? []}
                        />
                      </button>
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section
        ref={releases}
        aria-labelledby="chosen-day"
        className="min-w-0 scroll-mb-28 xl:sticky xl:top-8"
      >
        <div key={day} className="month-releases">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
            <h3
              id="chosen-day"
              className={cn("text-base font-semibold text-ink", day === today && "text-accent")}
            >
              <time dateTime={day}>{heading}</time>
            </h3>
            <p className="text-xs text-ink-muted">{detail}</p>
          </div>
          {entries.length > 0 ? (
            <ul className="panel divide-y divide-divider overflow-hidden">
              {entries.map((entry) => (
                <CalendarRow key={entry.id} entry={entry} />
              ))}
            </ul>
          ) : (
            <div className="panel space-y-4 p-6 text-center text-sm text-ink-soft">
              <p>
                {nextRelease
                  ? `Nothing comes out in ${writeMonth(month)}.`
                  : "Nothing on this day."}
              </p>
              {nextRelease && (
                <Button variant="secondary" onClick={() => choose(nextRelease.day, "day")}>
                  Go to {writeMonth(monthOf(nextRelease.day))}
                </Button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
