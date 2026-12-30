"use client";

import { useEffect } from "react";
import { posterTransitionName, rememberPoster, titleRouteId } from "@/lib/motion/poster-handoff";
import { prefersReducedMotion } from "@/lib/motion/theme-reveal";

const MAX_TILT_DEGREES = 9;
const POINTER_PROPERTIES = ["--rx", "--ry", "--px", "--py"];

/**
 * One listener for every pointer-driven effect, so cards can stay server components.
 * Elements opt in with data-fx="tilt" | "glow" | "parallax"; motion.css reads the variables.
 */
export function PointerEffects() {
  useEffect(() => {
    let active: HTMLElement | null = null;
    let bounds: DOMRect | null = null;
    let frame = 0;

    const release = () => {
      for (const property of POINTER_PROPERTIES) active?.style.removeProperty(property);
      active = null;
      bounds = null;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const { target, clientX, clientY } = event;

      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = target instanceof Element ? target.closest<HTMLElement>("[data-fx]") : null;
        if (element !== active) {
          release();
          active = element;
        }
        if (!element || prefersReducedMotion()) return;

        // Measured once per hover: the tilt itself changes the box and would cause jitter.
        bounds ??= element.getBoundingClientRect();
        const x = Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width));
        const y = Math.min(1, Math.max(0, (clientY - bounds.top) / bounds.height));
        element.style.setProperty("--mx", `${x * 100}%`);
        element.style.setProperty("--my", `${y * 100}%`);

        if (element.dataset.fx === "tilt") {
          element.style.setProperty("--rx", `${(0.5 - y) * 2 * MAX_TILT_DEGREES}deg`);
          element.style.setProperty("--ry", `${(x - 0.5) * 2 * MAX_TILT_DEGREES}deg`);
        } else if (element.dataset.fx === "parallax") {
          element.style.setProperty("--px", `${(x - 0.5) * 2}`);
          element.style.setProperty("--py", `${(y - 0.5) * 2}`);
        }
      });
    };

    const onScroll = () => {
      bounds = null;
    };

    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      const routeId = link && titleRouteId(link.pathname);
      if (!routeId) return;
      const image = (link.closest("article") ?? link).querySelector<HTMLImageElement>(
        "[data-poster] img",
      );
      if (image?.currentSrc) {
        rememberPoster({ name: posterTransitionName(routeId), src: image.currentSrc });
      }
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", release);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      cancelAnimationFrame(frame);
      release();
      document.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", release);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  return null;
}
