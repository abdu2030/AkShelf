import { z } from "zod";
import { TAG_COLORS, TAG_LIMIT, toTagName } from "@/lib/tags/tag";

export const tagNameSchema = z
  .string()
  .max(1000)
  .transform(toTagName)
  .pipe(z.string().min(1).max(TAG_LIMIT));

export const changeTagsSchema = z.object({
  source: z.enum(["tmdb", "anilist"]),
  id: z.string().min(1).max(200),
  change: z.discriminatedUnion("type", [
    z.object({ type: z.literal("add"), name: tagNameSchema }),
    z.object({ type: z.literal("remove"), name: tagNameSchema }),
    z.object({
      type: z.literal("color"),
      name: tagNameSchema,
      color: z.enum(TAG_COLORS).nullable(),
    }),
  ]),
});

export type ChangeTagsInput = z.infer<typeof changeTagsSchema>;
export type TaggedTitle = Pick<ChangeTagsInput, "source" | "id">;
