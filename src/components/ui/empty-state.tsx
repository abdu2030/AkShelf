import React from "react";
import { cn } from "@/lib/utils/cn";
import Link from "next/link";
import { Button } from "./button";

export interface EmptyStateProps {
  icon: React.ReactNode;
  headline: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  className?: string;
}

export function EmptyState({
  icon,
  headline,
  body,
  actionLabel,
  onAction,
  actionHref,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center py-12 md:py-16 px-6 max-w-lg mx-auto select-none",
        "border-y border-divider my-4 md:my-8",
        className,
      )}
    >
      <div className="empty-orbit rise mb-10 mt-6 flex items-center justify-center">
        <div className="relative z-10 h-24 w-20 rounded-xl bg-surface-elevated flex items-center justify-center border border-divider text-accent rotate-[-6deg] shadow-xl">
          <span className="[&_svg]:h-12 [&_svg]:w-12 text-accent" aria-hidden="true">
            {icon}
          </span>
        </div>
      </div>

      <h3 className="text-lg md:text-xl font-bold font-display text-ink tracking-tight mb-2 drop-shadow-sm">
        {headline}
      </h3>

      {body && (
        <p className="text-sm md:text-base text-ink-soft font-medium leading-relaxed mb-6 max-w-sm">
          {body}
        </p>
      )}

      {actionLabel && (
        <div>
          {actionHref ? (
            <Link href={actionHref} className="archive-action archive-action-primary">
              {actionLabel}
            </Link>
          ) : (
            <Button variant="primary" size="large" onClick={onAction}>
              {actionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
