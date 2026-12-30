import React from "react";
import { cn } from "@/lib/utils/cn";

/**
 * A number whose digits roll into place like a film counter.
 * CSS only: the server renders the final value, and assistive technology reads it as plain text.
 */
export function RollingNumber({
  value,
  className,
}: {
  value: number | string;
  className?: string;
}) {
  const text = String(value);
  return (
    <span className={cn("relative inline-flex", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex leading-none">
        {[...text].map((char, index) =>
          /\d/.test(char) ? (
            <span key={index} className="rolling-digit">
              <span
                className="rolling-strip"
                style={{ "--digit": char, "--i": index } as React.CSSProperties}
              />
            </span>
          ) : (
            <span key={index}>{char}</span>
          ),
        )}
      </span>
    </span>
  );
}
