import React from "react";
import type { Slide } from "@/lib/insights/review";
import { withVars } from "@/lib/utils/with-vars";
import { MOODS } from "./moods";
import "./story.css";

/**
 * The dark room in which the Year in Review plays. It is dark in the light theme as well, like a
 * cinema. The light takes the mood of the slide.
 */
export const StoryStage = ({
  label,
  mood = "opening",
  children,
}: {
  label: string;
  mood?: Slide["kind"];
  children: React.ReactNode;
}) => (
  <main
    id="main-content"
    tabIndex={-1}
    aria-label={label}
    data-theme="dark"
    style={withVars({ "--mood-1": MOODS[mood][0], "--mood-2": MOODS[mood][1] })}
    className="story"
  >
    <div className="story-light" aria-hidden="true">
      <span />
      <span />
    </div>
    {children}
  </main>
);
