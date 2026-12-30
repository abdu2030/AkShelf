import React from "react";

/**
 * Slow-moving light behind every page. Rendered once in the root layout, so it keeps drifting
 * across navigations instead of restarting with each page.
 */
export function AmbientBackdrop() {
  return (
    <div className="ambient" aria-hidden="true">
      <span className="ambient-blob" />
      <span className="ambient-blob" />
      <span className="ambient-blob" />
      <span className="ambient-beam" />
      <span className="ambient-grain" />
    </div>
  );
}
