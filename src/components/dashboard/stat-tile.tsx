import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils/cn";
import { ArrowUpRight } from "lucide-react";
import { RollingNumber } from "@/components/motion/rolling-number";
import { Skeleton } from "@/components/ui/skeleton";

export type StatTileVariant = "total" | "watched" | "watching" | "plan_to_watch";

export interface StatTileProps {
  label: string;
  count: number;
  href: string;
  variant?: StatTileVariant;
  className?: string;
  testId?: string;
}

const variantStyles: Record<StatTileVariant, { dotColor: string; glow: string }> = {
  total: { dotColor: "bg-accent", glow: "var(--accent)" },
  watched: { dotColor: "bg-status-watched-dot", glow: "var(--status-watched-dot)" },
  watching: { dotColor: "bg-status-watching-dot", glow: "var(--status-watching-dot)" },
  plan_to_watch: { dotColor: "bg-status-plan-dot", glow: "var(--status-plan-dot)" },
};

export function StatTile({
  label,
  count,
  href,
  variant = "total",
  className,
  testId,
}: StatTileProps) {
  const styles = variantStyles[variant];

  return (
    <Link
      href={href}
      data-testid={testId}
      data-fx="glow"
      aria-label={`${label}: ${count} titles. Click to view in library.`}
      style={{ "--glow": styles.glow } as React.CSSProperties}
      className={cn(
        "panel group flex flex-col justify-between p-4 sm:p-5",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        "select-none min-h-[124px]",
        className,
      )}
    >
      {/* Top row: Status indicator dot + Label + Arrow */}
      <div className="relative flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              "w-2 h-2 rounded-full shrink-0 transition-transform group-hover:scale-125",
              styles.dotColor,
            )}
            aria-hidden="true"
          />
          <span className="text-xs sm:text-sm font-medium text-ink-muted truncate">{label}</span>
        </div>

        <ArrowUpRight
          className="w-3.5 h-3.5 text-ink-muted/50 group-hover:text-ink transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0"
          aria-hidden="true"
        />
      </div>

      {/* Bottom row: Large bold count numeral */}
      <div className="relative mt-3 text-4xl sm:text-5xl font-semibold tracking-tight tabular-nums text-ink">
        <RollingNumber value={count} />
      </div>
    </Link>
  );
}

export function StatTileSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid="stat-tile-skeleton"
      className={cn("panel flex flex-col justify-between p-4 sm:p-5 min-h-[124px]", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-4 w-24 rounded-md" />
        <Skeleton className="h-3.5 w-3.5 rounded-full" />
      </div>
      <div className="mt-3">
        <Skeleton className="h-8 w-16 rounded-md" />
      </div>
    </div>
  );
}
