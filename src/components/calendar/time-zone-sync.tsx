"use client";

import { startTransition, useEffect } from "react";
import { saveTimeZoneAction } from "@/actions/calendar";

/** Tells the server where this browser is, if that is not what the page was made for. */
export function TimeZoneSync({ saved }: { saved: string | null }) {
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!here || here === saved) return;
    startTransition(async () => {
      try {
        await saveTimeZoneAction(here);
      } catch {
        // Without a connection the page stays as it is, and says which time zone it shows.
      }
    });
  }, [saved]);
  return null;
}
