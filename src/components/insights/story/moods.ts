import type { Slide } from "@/lib/insights/review";

/** The two lights of each slide, on the stage and in its image: top right, and bottom left */
export const MOODS: Record<Slide["kind"], [string, string]> = {
  opening: ["#8a4b23", "#4a2a55"],
  time: ["#8f5417", "#27405e"],
  counts: ["#7b4520", "#1f4f77"],
  cast: ["#1c5f59", "#5a2f5e"],
  edges: ["#1c5f59", "#7a4a2b"],
  months: ["#35478c", "#1f6a6f"],
  series: ["#7a2f4f", "#3a2a6e"],
  genres: ["#553a88", "#1f5f7a"],
  ratings: ["#8a5d12", "#7a2f2f"],
  streak: ["#9a3f1b", "#6e5212"],
  closing: ["#8a4b23", "#2b5a52"],
};
