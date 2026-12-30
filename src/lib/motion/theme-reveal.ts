/** True when the system or the in-app setting asks for less motion. */
export function prefersReducedMotion(): boolean {
  return (
    document.documentElement.dataset.motion === "reduced" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Applies a theme change as a circle growing out of the element that triggered it. */
export function revealTheme(applyTheme: () => void, trigger: Element): void {
  if (typeof document.startViewTransition !== "function" || prefersReducedMotion()) {
    applyTheme();
    return;
  }

  const root = document.documentElement;
  const { left, top, width, height } = trigger.getBoundingClientRect();
  root.style.setProperty("--reveal-x", `${left + width / 2}px`);
  root.style.setProperty("--reveal-y", `${top + height / 2}px`);
  root.classList.add("theme-reveal");

  const transition = document.startViewTransition(applyTheme);
  transition.finished.finally(() => root.classList.remove("theme-reveal"));
}
