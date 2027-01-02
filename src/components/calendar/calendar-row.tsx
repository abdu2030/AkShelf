import React from "react";
import Link from "next/link";
import { Film, Sparkles, Tv } from "lucide-react";
import { ArchiveImage } from "@/components/ui/archive-image";
import type { CalendarEntry } from "@/lib/releases/calendar";
import { cn } from "@/lib/utils/cn";
import { formatMediaType } from "@/lib/utils/format";
import { describeEpisodes } from "./describe";

const placeholderIcons = { MOVIE: Film, TV: Tv, ANIME: Sparkles };

/** A small poster. The title is always written beside it or in the label around it. */
export function CalendarPoster({
  entry,
  className,
  sizes = "56px",
}: {
  entry: Pick<CalendarEntry, "type" | "posterUrl">;
  className: string;
  /** How wide it is at most, which decides which picture is loaded. */
  sizes?: string;
}) {
  const Placeholder = placeholderIcons[entry.type];
  return (
    <span
      className={cn(
        "relative shrink-0 overflow-hidden border border-divider bg-surface-elevated",
        className,
      )}
    >
      {entry.posterUrl ? (
        <ArchiveImage
          src={entry.posterUrl}
          alt=""
          decorative
          sizes={sizes}
          className="object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <span className="flex h-full items-center justify-center text-ink-muted">
          <Placeholder className="h-1/3 w-1/2 opacity-60" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

/** One release of a day, which leads to the page of its title. */
export function CalendarRow({ entry }: { entry: CalendarEntry }) {
  return (
    <li>
      <Link
        href={entry.href}
        className="group flex items-center gap-3.5 p-3 sm:px-4 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <CalendarPoster entry={entry} className="block h-[72px] w-12 rounded-lg" />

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
