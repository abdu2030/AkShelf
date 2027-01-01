"use client";

import { useSyncExternalStore } from "react";
import { formatDate, formatDay } from "@/lib/utils/format";
import { useIsClient } from "@/lib/utils/use-is-client";

const neverChanges = () => () => {};

const format = (iso: string, timeZone?: string) =>
  new Date(iso).toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone });

/** A date and time where the visitor is. The server does not know that, so it starts with UTC. */
export function LocalTime({ iso, className }: { iso: string; className?: string }) {
  const text = useSyncExternalStore(
    neverChanges,
    () => format(iso),
    () => `${format(iso, "UTC")} UTC`,
  );
  return (
    <time dateTime={iso} className={className}>
      {text}
    </time>
  );
}

/** A date such as "Today" where the visitor is. It starts with the day in UTC as well. */
export function LocalDate({ date }: { date: string }) {
  const isClient = useIsClient();
  return isClient ? formatDate(date) : formatDay(new Date(date).toISOString().slice(0, 10));
}
