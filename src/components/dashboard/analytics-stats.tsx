import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RollingNumber } from "@/components/motion/rolling-number";
import { cn } from "@/lib/utils/cn";
import { DashboardAnalytics } from "@/lib/dashboard";
import { Skeleton } from "@/components/ui/skeleton";

export interface AnalyticsStatsProps {
  analytics: DashboardAnalytics;
  className?: string;
}

const RING_RADIUS = 52;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const cardClass = "panel flex flex-col gap-6 p-5 sm:p-6";
const footerLinkClass =
  "mt-auto text-xs font-semibold text-accent hover:text-ink transition-colors inline-flex items-center gap-1 self-start min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm";

function CardHeading({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="relative space-y-1">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="text-xs text-ink-muted">{detail}</p>
    </div>
  );
}

export function AnalyticsStats({ analytics, className }: AnalyticsStatsProps) {
  const { countsByType, averageRating, ratedCount, totalWatchedEpisodes } = analytics;

  // The order and colour of each format are fixed, so they never change with the numbers.
  const formats = [
    { type: "MOVIE", label: "Movies", count: countsByType.movies, color: "var(--viz-movie)" },
    { type: "TV", label: "TV Shows", count: countsByType.tv, color: "var(--viz-tv)" },
    { type: "ANIME", label: "Anime", count: countsByType.anime, color: "var(--viz-anime)" },
  ];
  const total = formats.reduce((sum, format) => sum + format.count, 0);
  const share = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

  return (
    <section
      aria-label="Shelf Analytics"
      data-testid="shelf-analytics"
      className={cn("scroll-reveal space-y-4", className)}
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold font-display text-ink tracking-tight">
          Collection DNA <span className="sr-only">Shelf Analytics</span>
        </h2>
        <Link href="/insights" className={cn(footerLinkClass, "mt-0")}>
          <span>See your hours and streaks</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr_1fr] gap-4 sm:gap-5">
        {/* 1. Format breakdown: one bar, with the links below doubling as its legend */}
        <div className={cardClass} data-fx="glow">
          <CardHeading title="Collection by Format" detail="Choose a format to open its shelf" />

          {total > 0 && (
            <div className="relative flex gap-0.5" aria-hidden="true">
              {formats
                .filter((format) => format.count > 0)
                .map((format) => (
                  <span
                    key={format.type}
                    className="viz-segment"
                    data-tip={`${format.label}: ${format.count} (${share(format.count)}%)`}
                    style={{ flexGrow: format.count, background: format.color }}
                  />
                ))}
            </div>
          )}

          <div className="relative -mx-2 my-auto space-y-1">
            {formats.map((format) => (
              <Link
                key={format.type}
                href={`/library?type=${format.type}`}
                className="group flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm font-medium text-ink-soft hover:bg-white/5 hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={`View ${format.count} ${format.label} in library`}
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-[4px] transition-transform group-hover:scale-125"
                  style={{ background: format.color }}
                  aria-hidden="true"
                />
                <span className="flex-1">{format.label}</span>
                <span className="text-xs tabular-nums text-ink-muted">{share(format.count)}%</span>
                <span className="w-8 text-right font-semibold tabular-nums text-ink">
                  {format.count}
                </span>
              </Link>
            ))}
          </div>
        </div>

        {/* 2. Average personal rating */}
        <div className={cardClass} data-fx="glow">
          <CardHeading
            title="Average Personal Rating"
            detail="Mean rating across your rated titles"
          />
          <div className="relative mx-auto h-36 w-36">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="8"
                className="stroke-surface-elevated"
              />
              {averageRating !== null && (
                <circle
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={RING_LENGTH}
                  strokeDashoffset={RING_LENGTH * (1 - averageRating / 10)}
                  className="viz-ring-value stroke-accent"
                  style={{ "--ring-length": RING_LENGTH } as React.CSSProperties}
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-ink">
              <span className="text-4xl font-semibold tabular-nums tracking-tight">
                {averageRating !== null ? <RollingNumber value={averageRating.toFixed(1)} /> : "—"}
              </span>
              {averageRating !== null && (
                <span className="mt-1 text-xs font-medium text-ink-muted">/ 10</span>
              )}
            </div>
          </div>
          <p className="relative text-center text-xs font-medium text-ink-muted">
            {ratedCount > 0
              ? `${ratedCount} ${ratedCount === 1 ? "title" : "titles"} rated`
              : "No titles rated yet"}
          </p>
          <Link href="/library?sort=rating-desc" className={cn("relative", footerLinkClass)}>
            <span>View highest rated</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* 3. Total watched episodes */}
        <div className={cardClass} data-fx="glow">
          <CardHeading title="Total Watched Episodes" detail="Logged across TV and anime series" />
          <div className="relative my-auto space-y-3">
            <p className="text-6xl font-semibold tabular-nums tracking-tight text-ink">
              <RollingNumber value={totalWatchedEpisodes} />
            </p>
            <p className="text-xs font-medium text-ink-muted">
              episodes recorded in your watch log
            </p>
          </div>
          <Link href="/history" className={cn("relative", footerLinkClass)}>
            <span>View watch history</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function AnalyticsStatsSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid="analytics-stats-skeleton"
      className={cn("space-y-4", className)}
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <Skeleton className="w-36 h-6 rounded-md" />
        <Skeleton className="w-64 h-4 rounded-md" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr_1fr] gap-4 sm:gap-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className={cn(cardClass, "min-h-[300px]")}>
            <div className="space-y-1">
              <Skeleton className="w-28 h-3 rounded" />
              <Skeleton className="w-40 h-3 rounded" />
            </div>
            <Skeleton className="w-full flex-1 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
