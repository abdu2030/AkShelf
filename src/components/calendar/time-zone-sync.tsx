"use client";

import { startTransition, useEffect } from "react";
import { saveTimeZoneAction } from "@/actions/calendar";
import { clockIn } from "@/lib/utils/time-zone";

const MINUTE_MS = 60 * 1000;

/**
 * Shows the page again if it was made for another time zone than the one of this browser, or for a
 * day that is over: an app on a phone stays open for days.
 */
export function TimeZoneSync({ saved, today }: { saved: string | null; today: string }) {
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!here) return;
    const clock = clockIn(here);
    // Asked once for every day. The clock of this device may differ from that of the server.
    let shown = here === saved ? today : "";
    const sync = () => {
      const day = clock.day(new Date());
      if (day === shown || document.visibilityState === "hidden") return;
      const before = shown;
      shown = day;
      startTransition(async () => {
        try {
          await saveTimeZoneAction(here);
        } catch {
          // Without a connection the page stays as it is, and the next minute tries again.
          shown = before;
        }
      });
    };
    sync();
    const timer = setInterval(sync, MINUTE_MS);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [saved, today]);
  return null;
}
