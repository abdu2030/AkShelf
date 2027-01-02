import React from "react";

/** A reel that never stops. Another `push` turns it on with a swing. */
export const FilmReel = ({ push }: { push?: React.Key | null }) => (
  <svg viewBox="0 0 200 200" className="film-reel" aria-hidden="true">
    <g key={push} fill="none" stroke="currentColor" strokeWidth="6">
      <circle cx="100" cy="100" r="94" />
      <circle cx="100" cy="100" r="11" />
      {[0, 72, 144, 216, 288].map((angle) => (
        <circle key={angle} cx="100" cy="47" r="25" transform={`rotate(${angle} 100 100)`} />
      ))}
    </g>
  </svg>
);
