"use client";

import { useSyncExternalStore } from "react";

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
