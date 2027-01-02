import React from "react";
import type { CalendarDay } from "@/lib/releases/calendar";
import { cn } from "@/lib/utils/cn";
import { CalendarRow } from "./calendar-row";
import { describeDay, writeDay } from "./describe";

/** What comes out, one section for every day on which something does. */
export function CalendarList({ days, today }: { days: CalendarDay[]; today: string }) {
  return (
    <div className="stagger space-y-8">
      {days.map(({ day, entries }) => {
        const { heading, detail } = describeDay(day, today);
        const isToday = day === today;
        return (
          <section
            key={day}
            aria-labelledby={`day-${day}`}
            className="calendar-day grid gap-3 md:grid-cols-[92px_1fr] md:gap-6"
          >
            <div
              aria-hidden="true"
              className={cn("calendar-date hidden md:flex", isToday && "calendar-date-today")}
            >
              <span className="text-[11px] font-semibold uppercase tracking-wider">
                {writeDay(day, { weekday: "short" })}
              </span>
              <span className="text-3xl font-semibold leading-none tabular-nums">
                {Number(day.slice(8))}
              </span>
              <span className="text-[11px] font-medium">{writeDay(day, { month: "short" })}</span>
            </div>

            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
                <h2
                  id={`day-${day}`}
                  className={cn("text-base font-semibold text-ink", isToday && "text-accent")}
                >
                  <time dateTime={day}>{heading}</time>
                </h2>
                <p className="text-xs text-ink-muted">{detail}</p>
              </div>
              <ul className="panel divide-y divide-divider overflow-hidden">
                {entries.map((entry) => (
                  <CalendarRow key={entry.id} entry={entry} />
                ))}
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}
