"use client";

import React, { useCallback, useEffect, useRef, useState, ViewTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { tellSlide } from "@/lib/insights/describe";
import type { Review } from "@/lib/insights/review";
import { useReducedMotion } from "@/lib/motion/use-reduced-motion";
import { cn } from "@/lib/utils/cn";
import { useIsClient } from "@/lib/utils/use-is-client";
import { StorySlide } from "./slides";
import { StoryStage } from "./stage";

/** A longer press holds the story, and does not turn the page when it ends. */
const HOLD_MS = 350;

/**
 * The Year in Review. The slides are a row that snaps into place, so the browser itself does the
 * swiping, also before React is there. Buttons, keys and the timer scroll that row.
 *
 * The timer is the animation of the bar at the top. It stands still while the page is in the
 * background, and with reduced motion there is none: the slides wait until they are turned.
 */
export function Story({ review }: { review: Review }) {
  const { year, slides } = review;
  const last = slides.length - 1;
  const router = useRouter();
  const isClient = useIsClient();
  const [at, setAt] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHeld, setIsHeld] = useState(false);
  const isPlaying = !useReducedMotion() && !isPaused && at < last;

  const trackRef = useRef<HTMLDivElement>(null);
  /** The slide to which the track was sent, until it is there */
  const targetRef = useRef<number | null>(null);
  const pressedAtRef = useRef(0);

  const go = useCallback(
    (next: number) => {
      const track = trackRef.current;
      if (!track || next < 0 || next > last) return;
      targetRef.current = next;
      setAt(next);
      // As the style says: smoothly, or at once with reduced motion
      track.scrollTo({ left: next * track.clientWidth });
    },
    [last],
  );
  const toggle = useCallback(() => {
    if (at === last) go(0);
    setIsPaused(at < last && !isPaused);
  }, [at, last, isPaused, go]);

  const closed = `/insights?year=${year}`;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const isOnControl = event.target instanceof Element && event.target.closest("a, button");
      if (event.key === "ArrowRight" || event.key === "PageDown") go(at + 1);
      else if (event.key === "ArrowLeft" || event.key === "PageUp") go(at - 1);
      else if (event.key === "Home") go(0);
      else if (event.key === "End") go(last);
      else if (event.key === " " && !isOnControl) toggle();
      else if (event.key === "Escape") router.replace(closed);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [at, last, go, toggle, router, closed]);

  // What comes into view plays its entrance, every time. Until then it is simply there.
  useEffect(() => {
    const track = trackRef.current!;
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach(({ target, isIntersecting }) =>
          target.toggleAttribute("data-in", isIntersecting),
        ),
      // The neighbours touch the edge, and that counts as in view
      { root: track, rootMargin: "0px -2px" },
    );
    for (const slide of track.children) observer.observe(slide);
    return () => observer.disconnect();
  }, []);

  // A phone that is turned keeps its slide.
  const atRef = useRef(at);
  useEffect(() => {
    atRef.current = at;
  }, [at]);
  useEffect(() => {
    const track = trackRef.current!;
    const observer = new ResizeObserver(() =>
      track.scrollTo({ left: atRef.current * track.clientWidth, behavior: "instant" }),
    );
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const onScroll = ({ currentTarget: track }: React.UIEvent<HTMLDivElement>) => {
    const place = track.scrollLeft / track.clientWidth;
    if (targetRef.current === null) setAt(Math.round(place));
    else if (Math.abs(place - targetRef.current) < 0.02) targetRef.current = null;
  };
  /** From now on, the hand leads and not a button */
  const letGo = () => {
    targetRef.current = null;
  };

  const onClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("a, button")) return;
    if (event.timeStamp - pressedAtRef.current > HOLD_MS) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    go(at + (event.clientX - left < width / 3 ? -1 : 1));
  };

  const { headline, detail } = tellSlide(slides[at], review);
  return (
    // No transition on the way in: what is pressed while it runs would be lost.
    <ViewTransition exit="story-close" default="none">
      <StoryStage label={`Your ${year} in review`} mood={slides[at].kind}>
        <div
          className="contents"
          data-playing={isPlaying && !isHeld}
          onFocus={({ target }) => {
            // Who uses the keyboard to look around needs the slide to stay.
            if (target.matches(":focus-visible")) setIsPaused(true);
          }}
        >
          <header className="story-top">
            <ol aria-hidden="true" className="story-bars">
              {slides.map(({ kind }, index) => (
                <li
                  key={kind}
                  data-state={index < at || at === last ? "done" : index === at ? "now" : undefined}
                >
                  <span onAnimationEnd={() => go(at + 1)} />
                </li>
              ))}
            </ol>
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium tabular-nums text-ink-soft">
                {at + 1} <span aria-hidden="true">/</span>
                <span className="sr-only">of</span> {slides.length}
              </p>
              <Link href={closed} replace aria-label="Close" title="Close" className="story-close">
                <X className="h-5 w-5" aria-hidden="true" />
              </Link>
            </div>
          </header>

          <div
            ref={trackRef}
            className="story-track"
            onScroll={onScroll}
            onWheel={letGo}
            onTouchStart={letGo}
            onPointerDown={({ timeStamp }) => {
              pressedAtRef.current = timeStamp;
              setIsHeld(true);
            }}
            onPointerUp={() => setIsHeld(false)}
            onPointerCancel={() => setIsHeld(false)}
            onPointerLeave={() => setIsHeld(false)}
            onClick={onClick}
          >
            {slides.map((slide, index) => (
              <section
                key={slide.kind}
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${slides.length}`}
                // Only after React is there, so that every slide can be used without it
                inert={isClient && index !== at}
                data-kind={slide.kind}
                data-in={index === 0 ? "" : undefined}
                className="story-slide"
              >
                <StorySlide slide={slide} review={review} />
              </section>
            ))}
          </div>

          <p role="status" aria-live={isPlaying ? "off" : "polite"} className="sr-only">
            {`${at + 1} of ${slides.length}: ${headline}. ${detail}`}
          </p>

          <div className="story-controls">
            <IconButton
              aria-label="Previous"
              variant="glass"
              aria-disabled={at === 0}
              onClick={() => go(at - 1)}
            >
              <ChevronLeft />
            </IconButton>
            <IconButton
              aria-label={at === last ? "Watch again" : isPaused ? "Play" : "Pause"}
              variant="glass"
              // With reduced motion nothing plays, so there is nothing to pause
              className={cn(at < last && "story-play")}
              onClick={toggle}
            >
              {at === last ? <RotateCcw /> : isPaused ? <Play /> : <Pause />}
            </IconButton>
            <IconButton
              aria-label="Next"
              variant="glass"
              aria-disabled={at === last}
              onClick={() => go(at + 1)}
            >
              <ChevronRight />
            </IconButton>
          </div>
        </div>
      </StoryStage>
    </ViewTransition>
  );
}
