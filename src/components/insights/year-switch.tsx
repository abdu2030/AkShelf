"use client";

import React, { useEffect, useRef } from "react";

export const nameOf = (year: number | null) => (year === null ? "All time" : String(year));

export interface YearSwitchProps {
  years: (number | null)[];
  chosen: number | null;
  onChoose: (year: number | null) => void;
}

/** Radio buttons, so that the arrow keys move from year to year. On a phone, the row can be swiped. */
export function YearSwitch({ years, chosen, onChoose }: YearSwitchProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rowRef.current;
    const label = row?.querySelector<HTMLElement>('[data-chosen="true"]');
    if (!row || !label) return;
    const space = row.getBoundingClientRect();
    const { left, width } = label.getBoundingClientRect();
    row.scrollBy({ left: left - space.left - (space.width - width) / 2 });
  }, [chosen]);

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Years</legend>
      <div ref={rowRef} className="chip-row overflow-x-auto scroll-smooth">
        <div
          className="view-switch"
          style={{ "--n": years.length, "--at": years.indexOf(chosen) } as React.CSSProperties}
        >
          {years.map((year) => (
            <label key={nameOf(year)} data-chosen={year === chosen} className="tabular-nums">
              <input
                type="radio"
                name="year"
                className="sr-only"
                checked={year === chosen}
                onChange={() => onChoose(year)}
              />
              {nameOf(year)}
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
