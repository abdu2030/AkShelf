import { useLayoutEffect, useRef } from "react";
import { describeActionError } from "@/lib/utils/action-error";

/** What a tracking action that threw answers, so that it is handled like one that was refused. */
export const failed = (thrown: unknown) => ({
  success: false,
  error: describeActionError(thrown, ""),
  status: undefined,
  change: undefined,
});

export const titleOf = (item: { externalSource: "tmdb" | "anilist"; externalId: string }) => ({
  titleExternalSource: item.externalSource,
  titleExternalId: item.externalId,
});

/**
 * A card goes away once it was answered. Whoever uses the keyboard then goes on with the card
 * beside it: with its button that matches `selector`.
 */
export function useNeighbourFocus(items: unknown[], selector: string) {
  const listRef = useRef<HTMLUListElement>(null);
  const focusedRef = useRef(-1);
  // Not useEffect, which waits until the animation of the card that goes away has ended.
  useLayoutEffect(() => {
    const index = focusedRef.current;
    focusedRef.current = -1;
    if (index < 0 || document.activeElement !== document.body) return;
    const buttons = listRef.current?.querySelectorAll<HTMLElement>(selector) ?? [];
    buttons[Math.min(index, buttons.length - 1)]?.focus();
  }, [items, selector]);
  return { listRef, focusedRef };
}
