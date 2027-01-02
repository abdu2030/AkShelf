"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChartNoAxesColumn, Clapperboard, Flame, Hourglass, Trophy, Tv } from "lucide-react";
import { RollingNumber } from "@/components/motion/rolling-number";
import { EmptyState } from "@/components/ui/empty-state";
import type { UntickedSeries } from "@/lib/insights/activity";
import { inDays, nameViewings } from "@/lib/insights/describe";
import {
  countByMonth,
  type Count,
  type DayCounts,
  type Statistics,
  type Streak,
} from "@/lib/insights/statistics";
import { yearOf } from "@/lib/releases/month";
import { cn } from "@/lib/utils/cn";
import { formatDay, formatNumber, plural } from "@/lib/utils/format";
import { showInAddress } from "@/lib/utils/show-in-address";
import { GenreChart, MonthChart, RatingChart } from "./charts";
import { FilmReel } from "./film-reel";
import { Heatmap } from "./heatmap";
import { InsightsHeader } from "./insights-header";
import { ReviewCard } from "./review-card";
import { YearSwitch, nameOf } from "./year-switch";

export interface Period extends Statistics {
  /** Null for all time */
  year: number | null;
}

function Card({
  icon: Icon,
  title,
  className,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: "true" }>;
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      data-fx="glow"
      className={cn("panel flex flex-col gap-4 p-5 sm:p-6", className)}
    >
      <h2 className="relative flex items-center gap-2 text-sm font-semibold text-ink-soft">
        <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A large number with its unit */
function Figure({ value, unit }: { value: number | string; unit?: string }) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <RollingNumber
        value={typeof value === "number" ? formatNumber(value) : value}
        className="text-5xl font-semibold tabular-nums tracking-tight text-ink sm:text-6xl"
      />
      {unit && <span className="text-base font-medium text-ink-muted sm:text-lg">{unit}</span>}
    </span>
  );
}

const detailClass = "relative text-sm leading-relaxed text-ink-muted";

function TimeCard({ period: { year, minutes, films, episodes } }: { period: Period }) {
  const unknown = nameViewings(films.withoutLength, episodes.withoutLength);
  return (
    <Card
      icon={Hourglass}
      title="Time watched"
      // The same height in every year, so that the cards below stay where they are
      className="col-span-2 min-h-60 overflow-hidden"
    >
      <FilmReel push={year} />
      <p className="relative flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {minutes === 0 && unknown ? (
          <span className="text-4xl font-semibold tracking-tight text-ink">Not known yet</span>
        ) : (
          <>
            <Figure
              value={Math.floor(minutes / 60)}
              unit={Math.floor(minutes / 60) === 1 ? "hour" : "hours"}
            />
            <Figure value={minutes % 60} unit="min" />
          </>
        )}
      </p>
      <div className="relative mt-auto space-y-2">
        {minutes > 0 && <p className={detailClass}>{inDays(minutes)}</p>}
        {films.count + episodes.count === 0 && (
          <p className={detailClass}>Nothing watched in {nameOf(year)} yet.</p>
        )}
        {unknown && (
          <p className={detailClass}>
            <strong className="font-semibold text-ink-soft">{unknown}</strong>{" "}
            {films.withoutLength + episodes.withoutLength === 1 ? "is" : "are"} missing from this
            time, because nobody knows the length yet. AkShelf keeps looking for it.
          </p>
        )}
      </div>
    </Card>
  );
}

function CountCard({
  icon,
  title,
  count: { count, rewatches },
}: {
  icon: React.ComponentProps<typeof Card>["icon"];
  title: string;
  count: Count;
}) {
  return (
    <Card icon={icon} title={title}>
      <p className="relative">
        <Figure value={count} />
      </p>
      <p className={cn(detailClass, "mt-auto")}>
        {rewatches > 0 ? `${plural(rewatches, "rewatch", "rewatches")} included` : "No rewatches"}
      </p>
    </Card>
  );
}

const streakClass = "col-span-2 sm:col-span-1 lg:col-span-2";

const daysOf = (streak: Streak | null) => (
  <p className="relative">
    <Figure value={streak?.days ?? 0} unit={streak?.days === 1 ? "day" : "days"} />
  </p>
);

function LongestStreakCard({ streak }: { streak: Streak | null }) {
  return (
    <Card icon={Trophy} title="Longest streak" className={streakClass}>
      {daysOf(streak)}
      <p className={cn(detailClass, "mt-auto")}>
        {!streak
          ? "Days in a row on which you watched something."
          : streak.days === 1
            ? formatDay(streak.to)
            : `${formatDay(streak.from)} – ${formatDay(streak.to)}`}
      </p>
    </Card>
  );
}

function CurrentStreakCard({ period, today }: { period: Period; today: string }) {
  const { year, currentStreak: streak, longestStreak } = period;
  const isOver = year !== null && year < Number(today.slice(0, 4));
  // At least as long as the current one
  const longest = longestStreak?.days ?? 0;
  return (
    <Card icon={Flame} title="Current streak" className={streakClass}>
      {isOver ? (
        <p className="relative">
          <Figure value="–" />
        </p>
      ) : (
        daysOf(streak)
      )}
      {streak && (
        <div className="relative space-y-2">
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-elevated">
            <div
              key={year}
              className="progress-fill h-full rounded-full bg-accent"
              style={{ width: `${(streak.days / longest) * 100}%` }}
            />
          </div>
          <p className={detailClass}>
            {streak.days === longest
              ? "This is your longest one"
              : `${plural(longest - streak.days, "more day")} to reach your longest one`}
            {year !== null && ` of ${year}`}.
          </p>
        </div>
      )}
      <p className={cn(detailClass, "mt-auto")}>
        {isOver
          ? `${year} is over.`
          : !streak
            ? "Watch something today to start one."
            : streak.to === today
              ? "You have watched something today already."
              : "Watch something today to keep it going."}
      </p>
    </Card>
  );
}

function LeftOut({ undated, series }: { undated: number; series: UntickedSeries[] }) {
  if (undated === 0 && series.length === 0) return null;
  return (
    <section aria-labelledby="left-out" className="rise space-y-3">
      <h2 id="left-out" className="text-sm font-semibold text-ink-soft">
        Good to know
      </h2>
      <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
        {undated > 0 && (
          <li>
            {plural(undated, "viewing has", "viewings have")} no date. They count for all time, but
            in no year and no streak.
          </li>
        )}
        {series.length > 0 && (
          <li>
            {plural(series.length, "series is", "series are")} marked as watched without a ticked
            episode. Nobody knows how much of them you saw, so they are not part of these numbers.
            <details>
              <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-sm font-semibold text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                Show them
              </summary>
              <ul className="flex flex-wrap gap-2 pb-2">
                {series.map(({ id, title, type }) => (
                  <li key={id}>
                    <Link
                      href={`/title/db-${id}?type=${type}`}
                      className="flex min-h-11 items-center rounded-full border border-divider px-4 font-medium text-ink-soft transition-colors hover:border-accent/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {title}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        )}
      </ul>
    </section>
  );
}

export interface InsightsViewProps {
  /** All time, and then the years from the newest on */
  periods: Period[];
  days: DayCounts;
  today: string;
  /** Such as "Addis Ababa (GMT+3)" */
  timeZone: string;
}

const hasAny = ({ films, episodes }: Period) => films.count + episodes.count > 0;

/** The year that the story is about. For all time, the last one that is over, and from December on this one. */
function reviewed(period: Period, periods: Period[], today: string): number | null {
  if (period.year !== null) return hasAny(period) ? period.year : null;
  const years = periods.filter(hasAny).flatMap(({ year }) => year ?? []);
  const isDecember = today.slice(5, 7) === "12";
  return years.find((year) => isDecember || year < yearOf(today)) ?? years[0] ?? null;
}

export function InsightsView({ periods, days, today, timeZone }: InsightsViewProps) {
  const address = useSearchParams();
  const inAddress = address.get("year");
  const [allTime] = periods;
  const period = periods.find(({ year }) => year !== null && String(year) === inAddress) ?? allTime;
  const { films, episodes, undated, untickedSeries } = period;
  const [message, setMessage] = useState("");

  const show = (year: number | null, day?: string) => {
    const query = new URLSearchParams();
    if (year !== null) query.set("year", String(year));
    if (day) query.set("day", day);
    showInAddress(query.size > 0 ? `/insights?${query}` : "/insights");
  };
  const choose = (year: number | null) => {
    show(year);
    const next = periods.find((other) => other.year === year)!;
    setMessage(
      `${nameOf(year)}: ${plural(Math.floor(next.minutes / 60), "hour")}, ${plural(next.films.count, "film")}, ${plural(next.episodes.count, "episode")}`,
    );
  };

  const isEmpty = !hasAny(allTime);
  const story = reviewed(period, periods, today);
  return (
    <div className="space-y-8 pb-12">
      <InsightsHeader />
      {isEmpty ? (
        <EmptyState
          icon={<ChartNoAxesColumn />}
          headline="No numbers yet"
          body="Mark a film as watched or tick an episode, and your hours and streaks begin here."
          actionLabel="Search titles"
          actionHref="/search"
        />
      ) : (
        <>
          <YearSwitch
            years={periods.map(({ year }) => year)}
            chosen={period.year}
            onChoose={choose}
          />
          <p role="status" className="sr-only">
            {message}
          </p>
          <div className="stagger grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
            <TimeCard period={period} />
            <CountCard icon={Clapperboard} title="Films" count={films} />
            <CountCard icon={Tv} title="Episodes" count={episodes} />
            <LongestStreakCard streak={period.longestStreak} />
            <CurrentStreakCard period={period} today={today} />
          </div>
          {story !== null && <ReviewCard year={story} isOver={story < yearOf(today)} />}
          {/* The key starts every year with its own days */}
          <Heatmap
            key={nameOf(period.year)}
            days={days}
            year={period.year}
            today={today}
            startDay={address.get("day")}
            onChoose={(day) => show(period.year, day)}
          />
          {/* Without a key, so that the bars glide from year to year */}
          <MonthChart months={countByMonth(days, period.year, today)} year={period.year} />
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <GenreChart counts={period.genres} year={period.year} />
            <RatingChart counts={period.ratings} year={period.year} />
          </div>
        </>
      )}
      <LeftOut undated={undated} series={untickedSeries} />
      {!isEmpty && (
        <p className="text-xs leading-relaxed text-ink-muted">
          A film counts every time you watched it. An episode counts when it is ticked, and again
          when you log a rewatch of its series. Days begin at midnight in {timeZone}.
        </p>
      )}
    </div>
  );
}
