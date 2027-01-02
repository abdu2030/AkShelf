import React from "react";
import Link from "next/link";
import { Film, Sparkles, Tv } from "lucide-react";
import { ArchiveImage } from "@/components/ui/archive-image";
import type { CalendarDay, CalendarEntry } from "@/lib/releases/calendar";
import { cn } from "@/lib/utils/cn";
import { formatEpisodePosition, formatMediaType } from "@/lib/utils/format";

const DAY_MS = 24 * 60 * 60 * 1000;
const placeholderIcons = { MOVIE: Film, TV: Tv, ANIME: Sparkles };

/** A day is the same everywhere, so it is read and written in UTC. */
const write = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(day).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

function describeDay(day: string, today: string) {
  const distance = (Date.parse(day) - Date.parse(today)) / DAY_MS;
  const weekday = write(day, { weekday: "long" });
  const date = write(day, {
    month: "long",
    day: "numeric",
    year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
  });
  if (distance === 0) return { heading: "Today", detail: `${weekday}, ${date}` };
  if (distance === 1) return { heading: "Tomorrow", detail: `${weekday}, ${date}` };
  return { heading: `${weekday}, ${date}`, detail: `In ${distance} days` };
}

function describeEpisodes({ season, firstEpisode, lastEpisode }: CalendarEntry) {
  if (firstEpisode === 0) return "Movie";
  const first = formatEpisodePosition(season, firstEpisode);
  if (firstEpisode === lastEpisode) return first;
  return `${first}–${lastEpisode} (${lastEpisode - firstEpisode + 1} episodes)`;
}

function CalendarRow({ entry }: { entry: CalendarEntry }) {
  const Placeholder = placeholderIcons[entry.type];
  return (
    <li>
      <Link
        href={entry.href}
        className="group flex items-center gap-3.5 p-3 sm:px-4 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <span className="relative h-[72px] w-12 shrink-0 overflow-hidden rounded-lg border border-divider bg-surface-elevated">
          {entry.posterUrl ? (
            <ArchiveImage
              src={entry.posterUrl}
              alt=""
              decorative
              sizes="48px"
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <span className="flex h-full items-center justify-center text-ink-muted">
              <Placeholder className="h-5 w-5 opacity-60" aria-hidden="true" />
            </span>
          )}
        </span>

        <span className="min-w-0 flex-1 space-y-1">
          <span className="line-clamp-2 text-sm font-semibold text-ink transition-colors group-hover:text-accent">
            {entry.title}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
            <span className="font-medium tabular-nums">{describeEpisodes(entry)}</span>
            {entry.type !== "MOVIE" && (
              <span className="text-ink-muted">{formatMediaType(entry.type)}</span>
            )}
            {entry.firstEpisode === 1 && (
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                Premiere
              </span>
            )}
          </span>
        </span>

        {entry.airsAt && (
          <time
            dateTime={entry.airsAt}
            className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-ink"
          >
            {entry.time}
          </time>
        )}
      </Link>
    </li>
  );
}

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
                {write(day, { weekday: "short" })}
              </span>
              <span className="text-3xl font-semibold leading-none tabular-nums">
                {Number(day.slice(8))}
              </span>
              <span className="text-[11px] font-medium">{write(day, { month: "short" })}</span>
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
