import React from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { CalendarPoster } from "@/components/calendar/calendar-row";
import { buttonVariants } from "@/components/ui/button";
import type { WatchedEntry } from "@/lib/insights/day";
import { nameDay, nameEpisodes, nameMinutes, nameViewings } from "@/lib/insights/describe";
import { formatMediaType } from "@/lib/utils/format";

function DayRow({ entry }: { entry: WatchedEntry }) {
  const { titleId, title, type, isFilm, season, episodes, rewatchId, minutes, time } = entry;
  return (
    <li>
      <Link
        href={`/title/db-${titleId}?type=${type}`}
        className="group flex items-center gap-3.5 p-3 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:px-4"
      >
        <CalendarPoster entry={entry} className="block h-[72px] w-12 rounded-lg" />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="line-clamp-2 text-sm font-semibold text-ink transition-colors group-hover:text-accent">
            {title}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
            <span className="font-medium tabular-nums">
              {isFilm ? "Movie" : nameEpisodes(season, episodes)}
            </span>
            {type !== "MOVIE" && <span className="text-ink-muted">{formatMediaType(type)}</span>}
            {minutes > 0 && (
              <span className="tabular-nums text-ink-muted">{nameMinutes(minutes)}</span>
            )}
            {rewatchId && (
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                Rewatch
              </span>
            )}
          </span>
        </span>
        {time && (
          <span className="shrink-0 whitespace-nowrap text-xs font-medium tabular-nums text-ink-muted">
            {time}
          </span>
        )}
      </Link>
    </li>
  );
}

/** What was watched on a day. It agrees with the square of that day in the heatmap. */
export function DayView({ day, entries }: { day: string; entries: WatchedEntry[] }) {
  const films = entries.filter(({ isFilm }) => isFilm).length;
  const episodes = entries.reduce((sum, entry) => sum + entry.episodes.length, 0);
  const minutes = entries.reduce((sum, entry) => sum + entry.minutes, 0);
  const unknown = entries.reduce((sum, entry) => sum + entry.withoutLength, 0);
  return (
    <div className="space-y-6">
      <section aria-labelledby="watched-day" className="rise space-y-4">
        <div className="space-y-1">
          <h2 id="watched-day" className="text-xl font-semibold tracking-tight text-ink">
            <time dateTime={day}>{nameDay(day)}</time>
          </h2>
          {entries.length > 0 && (
            <p className="text-sm tabular-nums text-ink-muted">
              {nameViewings(films, episodes)}
              {minutes > 0 && `, ${nameMinutes(minutes)}`}
              {unknown > 0 && `, ${unknown} of unknown length`}
            </p>
          )}
        </div>
        {entries.length > 0 ? (
          <ul className="panel divide-y divide-divider overflow-hidden">
            {entries.map((entry) => (
              <DayRow key={`${entry.titleId} ${entry.season} ${entry.rewatchId}`} entry={entry} />
            ))}
          </ul>
        ) : (
          <p className="panel p-6 text-center text-sm text-ink-soft">
            You watched nothing on this day, or it has no date yet.
          </p>
        )}
      </section>
      <p className="flex flex-wrap gap-3">
        <Link
          href={`/insights?year=${day.slice(0, 4)}&day=${day}`}
          className={buttonVariants({ variant: "secondary" })}
        >
          See the year {day.slice(0, 4)}
        </Link>
        <Link href="/history" className={buttonVariants({ variant: "ghost" })}>
          <History className="mr-2 h-4 w-4" aria-hidden="true" />
          Whole history
        </Link>
      </p>
    </div>
  );
}
