"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChartColumn, Star, Table2, Tags } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { GenreCounts, Month, RatingCounts } from "@/lib/insights/statistics";
import { cn } from "@/lib/utils/cn";
import { formatNumber, formatShortNumber, plural } from "@/lib/utils/format";

/** As many genres as fit beside the ratings. The others are in the table. */
const GENRES = 8;

const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

interface TableProps {
  columns: string[];
  /** The first cell names the row */
  rows: (string | number)[][];
}

function DataTable({ name, columns, rows }: TableProps & { name: string }) {
  return (
    <table className="chart-table">
      <caption className="sr-only">{name}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([head, ...cells]) => (
          <tr key={head}>
            <th scope="row">{head}</th>
            {cells.map((cell, index) => (
              <td key={index}>{typeof cell === "number" ? formatNumber(cell) : cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A chart with its numbers as a table. The table is always there for a screen reader, which cannot
 * see the chart, and everybody else can switch to it.
 */
function ChartCard({
  icon: Icon,
  title,
  /** Such as "in 2026" */
  when,
  detail,
  table,
  empty,
  note,
  className,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: "true" }>;
  title: string;
  when: string;
  detail: string;
  table: TableProps;
  /** What to say instead of a chart without numbers */
  empty?: string | false;
  note?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const [isTable, setIsTable] = useState(false);
  const chartRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    // The bars grow once they can be seen. Until then they are there at full size.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      chart.dataset.seen = "true";
      observer.disconnect();
    });
    observer.observe(chart);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      aria-label={title}
      data-fx="glow"
      className={cn("panel flex min-w-0 flex-col gap-5 p-5 sm:p-6", className)}
    >
      <div className="relative flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
            <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
            {title}
          </h2>
          <p className="text-sm text-ink-muted">{empty || detail}</p>
        </div>
        {!empty && (
          <button
            type="button"
            aria-pressed={isTable}
            aria-label={`${title} as a table`}
            onClick={() => setIsTable(!isTable)}
            className={cn(
              buttonVariants({ variant: "ghost" }),
              "-my-2.5 -mr-2 shrink-0 gap-2 aria-pressed:text-accent",
            )}
          >
            <Table2 className="h-4 w-4" aria-hidden="true" />
            Table
          </button>
        )}
      </div>
      {/* Stays there without numbers, because the observer waits for it */}
      <div
        ref={chartRef}
        aria-hidden="true"
        hidden={isTable || Boolean(empty)}
        className="relative"
      >
        {children}
      </div>
      {!empty && (
        <div className={isTable ? "rise relative" : "sr-only"}>
          <DataTable name={`${title} ${when}`} {...table} />
        </div>
      )}
      {!empty && note && (
        <p className="relative mt-auto text-xs leading-relaxed text-ink-muted">{note}</p>
      )}
    </section>
  );
}

const withVars = (vars: Record<`--${string}`, string | number>) => vars as React.CSSProperties;

/** Columns on one line, each with its number on top. They share one scale. */
function Columns({
  items,
  color,
  shortName = Infinity,
  className,
}: {
  items: { name: string; count: number; isToCome?: boolean }[];
  color: string;
  /** How many letters of a name a phone shows, if not all */
  shortName?: number;
  className?: string;
}) {
  const highest = Math.max(...items.map(({ count }) => count), 1);
  return (
    <div className={cn("chart-columns", className)} style={withVars({ "--bar": color })}>
      {items.map(({ name, count, isToCome }, index) => (
        <div key={index} className="chart-column">
          <div className="chart-plot">
            {count > 0 && <span>{formatShortNumber(count)}</span>}
            <div
              className="chart-bar"
              style={withVars({ "--size": count / highest, "--i": index })}
            />
          </div>
          <span className={cn("chart-name", isToCome && "opacity-50")}>
            {/* Twelve names of months do not fit on a small phone, but their first letters do */}
            {name.slice(0, shortName)}
            <span className="max-sm:hidden">{name.slice(shortName)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

const whenOf = (year: number | null) => (year === null ? "so far" : `in ${year}`);

export function MonthChart({ months, year }: { months: Month[]; year: number | null }) {
  const when = year === null ? "in the last twelve months" : whenOf(year);
  const series = [
    { key: "films", name: "Films", color: "var(--viz-movie)" },
    { key: "episodes", name: "Episodes", color: "var(--viz-tv)" },
  ] as const;
  return (
    <ChartCard
      icon={ChartColumn}
      title="Films and episodes per month"
      when={when}
      detail="Each has a scale of its own, because most people watch more episodes than films."
      empty={
        months.every(({ films, episodes }) => films + episodes === 0) &&
        `Nothing watched ${when} yet.`
      }
      table={{
        columns: ["Month", "Films", "Episodes"],
        rows: months
          .filter(({ isToCome }) => !isToCome)
          .map(({ month, films, episodes }) => [
            longMonth.format(new Date(month)),
            films,
            episodes,
          ]),
      }}
    >
      <div className="grid gap-6 xl:grid-cols-2 xl:gap-10">
        {series.map(({ key, name, color }) => (
          <div key={key}>
            <p className="mb-2 flex items-center gap-2 text-sm font-medium text-ink-soft">
              <span className="h-3 w-3 rounded-[4px]" style={{ background: color }} />
              {name}
            </p>
            <Columns
              color={color}
              shortName={1}
              items={months.map(({ month, isToCome, ...counts }) => ({
                name: shortMonth.format(new Date(month)),
                count: counts[key],
                isToCome,
              }))}
            />
          </div>
        ))}
      </div>
    </ChartCard>
  );
}

const shareOf = (count: number, all: number) => {
  const percent = (count / all) * 100;
  return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
};

export function GenreChart({
  counts: { genres, titles, withoutGenre },
  year,
}: {
  counts: GenreCounts;
  year: number | null;
}) {
  const when = whenOf(year);
  const hidden = genres.length - GENRES;
  return (
    <ChartCard
      icon={Tags}
      title="Genres"
      when={when}
      detail={`Share of the ${plural(titles, "title")} you watched ${when}.`}
      empty={titles === 0 && `No genre of what you watched ${when} is known.`}
      table={{
        columns: ["Genre", "Titles", "Share"],
        rows: genres.map(({ name, titles: count }) => [name, count, shareOf(count, titles)]),
      }}
      note={
        <>
          Many titles have several genres, so the shares add up to more than 100%.
          {hidden > 0 && ` ${plural(hidden, "more genre is", "more genres are")} in the table.`}
          {withoutGenre > 0 &&
            ` ${plural(withoutGenre, "title has", "titles have")} no known genre and ${withoutGenre === 1 ? "is" : "are"} left out.`}
        </>
      }
    >
      <ul className="space-y-1.5" style={withVars({ "--bar": "var(--accent)" })}>
        {genres.slice(0, GENRES).map(({ name, titles: count }, index) => (
          <li key={name} className="chart-row">
            <span className="truncate text-sm text-ink-soft">{name}</span>
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="chart-bar"
                style={withVars({ "--size": count / genres[0].titles, "--i": index })}
              />
              <span className="text-sm font-semibold tabular-nums text-ink">
                {shareOf(count, titles)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

export function RatingChart({
  counts: { counts, rated, average },
  year,
}: {
  counts: RatingCounts;
  year: number | null;
}) {
  return (
    <ChartCard
      icon={Star}
      title="Your ratings"
      when={whenOf(year)}
      detail={`${plural(rated, "title")} rated, ${average?.toFixed(1)} on average.`}
      empty={
        rated === 0 &&
        (year === null
          ? "You have not rated anything yet."
          : `Nothing you watched in ${year} is rated.`)
      }
      table={{
        columns: ["Rating", "Titles"],
        rows: counts.map((count, index) => [
          index === 9 ? "10" : `${index + 1} to ${index + 1}.9`,
          count,
        ]),
      }}
      note="A rating of 8.9 is part of 8."
    >
      <Columns
        className="chart-columns-tall"
        color="var(--accent)"
        items={counts.map((count, index) => ({ name: String(index + 1), count }))}
      />
    </ChartCard>
  );
}
