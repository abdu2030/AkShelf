import { ViewTransition } from "react";
import { FilmReel } from "@/components/insights/film-reel";
import { StoryStage } from "@/components/insights/story/stage";
import { STAGE_TRANSITION } from "@/components/insights/story/transition";

/** The card on Insights grows into this, which is there at once. */
export default function ReviewLoading() {
  return (
    <ViewTransition name={STAGE_TRANSITION} share="story-open" default="none">
      <StoryStage label="Year in Review">
        <div className="story-loading" role="status">
          <FilmReel />
          <p className="text-sm text-ink-soft">Rewinding your year…</p>
        </div>
      </StoryStage>
    </ViewTransition>
  );
}
