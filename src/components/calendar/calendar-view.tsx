"use client";

import React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, Clock, List } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import type { CalendarDay } from "@/lib/releases/calendar";
import { showInAddress } from "@/lib/utils/show-in-address";
import { CalendarList } from "./calendar-list";
import { MonthView } from "./month-view";

const views = [
  { name: "list", label: "List", href: "/calendar", icon: List },
  { name: "month", label: "Month", href: "/calendar?view=month", icon: CalendarDays },
];

export interface CalendarViewProps {
  /** From the start of this month on */
  days: CalendarDay[];
  today: string;
  /** Such as "Addis Ababa (GMT+3)" */
  timeZone: string;
}

export function CalendarView({ days, today, timeZone }: CalendarViewProps) {
  const params = useSearchParams();
  const view = params.get("view") === "month" ? "month" : "list";
  const upcoming = days.filter(({ day }) => day >= today);

  return (
    <div className="space-y-8 pb-12">
      <PageHeader
        title="Calendar"
        eyebrow="05 / Coming up"
        subtitle="New episodes and films of the titles you are watching or plan to watch."
        actions={
          <>
            <p className="mr-2 flex items-center gap-2 text-xs text-ink-soft">
              <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
              Times in {timeZone}
            </p>
            {days.length > 0 && (
              <div
                role="group"
                aria-label="View"
                className="view-switch"
                style={
                  {
                    "--n": views.length,
                    "--at": views.findIndex(({ name }) => name === view),
                  } as React.CSSProperties
                }
              >
                {views.map(({ name, label, href, icon: Icon }) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={view === name}
                    onClick={() => view !== name && showInAddress(href)}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </>
        }
      />
      {view === "month" && days.length > 0 ? (
        <MonthView
          days={days}
          today={today}
          startDay={params.get("day")}
          onChoose={(day) =>
            // Without a day, so that a bookmark of today is one of every day
            showInAddress(`/calendar?view=month${day === today ? "" : `&day=${day}`}`)
          }
        />
      ) : upcoming.length > 0 ? (
        <CalendarList days={upcoming} today={today} />
      ) : (
        <EmptyState
          icon={<CalendarDays />}
          headline="Nothing is coming up"
          body="Release dates are looked up once a day, so a title that you have just added can take until tomorrow."
          actionLabel="Search titles"
          actionHref="/search"
        />
      )}
      <p className="text-xs text-ink-muted">
        You can also see these dates{" "}
        <Link
          href="/settings#calendar-link"
          className="rounded-sm font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          in the calendar of your phone
        </Link>
        .
      </p>
    </div>
  );
}
