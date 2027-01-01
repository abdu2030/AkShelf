import { z } from "zod";
import { NOTE_LIMIT, toNote } from "@/lib/notes/note";

export const noteSchema = z
  .string()
  .max(NOTE_LIMIT)
  .nullable()
  .transform((text) => (text === null ? null : toNote(text)));

export const saveNoteSchema = z.object({
  source: z.enum(["tmdb", "anilist"]),
  id: z.string().min(1).max(200),
  note: noteSchema,
  /** The notes that the sender may replace: the one it started from and those it sent since. */
  from: z.array(noteSchema).min(1).max(10),
});

export type SaveNoteInput = z.infer<typeof saveNoteSchema>;
