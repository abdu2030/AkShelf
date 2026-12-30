import React, { ViewTransition } from "react";

/**
 * Lets a poster travel between a card and the title page instead of being replaced.
 * Names must be unique per page, so pass one only where a title can appear once.
 */
export function SharedPoster({ name, children }: { name?: string; children: React.ReactNode }) {
  if (!name) return <>{children}</>;
  return (
    <ViewTransition name={name} share="poster-morph" default="none">
      {children}
    </ViewTransition>
  );
}
