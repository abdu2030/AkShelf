import { z } from "zod";

const titleShape = {
  source: z.enum(["tmdb", "anilist"]),
  id: z.string().min(1).max(200),
};

/** Somewhere in the world it is this day already. */
const latestDay = () => new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const logRewatchSchema = z.object({
  ...titleShape,
  /** Made by the page, so that a request which is sent twice logs one rewatch. */
  rewatchId: z.uuid(),
  day: z.iso
    .date()
    .refine((day) => day >= "1900-01-01" && day <= latestDay())
    .nullable(),
  rating: z
    .number()
    .min(1)
    .max(10)
    .transform((rating) => Math.round(rating * 100) / 100)
    .nullable(),
});

export const removeRewatchSchema = z.object({
  ...titleShape,
  rewatchId: z.string().min(1).max(200),
});

export type LogRewatchInput = z.infer<typeof logRewatchSchema>;
export type RemoveRewatchInput = z.infer<typeof removeRewatchSchema>;
export type WatchedTitle = Pick<LogRewatchInput, "source" | "id">;
