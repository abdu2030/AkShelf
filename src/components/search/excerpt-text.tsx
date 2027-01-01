import type { Excerpt } from "@/lib/utils/excerpt";

/** A piece of a note with the found words highlighted. */
export function ExcerptText({ excerpt }: { excerpt: Excerpt }) {
  return (
    <span dir="auto" className="block truncate text-xs text-ink-muted">
      {excerpt.before}
      <mark className="rounded-[3px] bg-accent/25 text-ink">{excerpt.match}</mark>
      {excerpt.after}
    </span>
  );
}
