/** Counted like `textarea.value.length`, so that the editor and the server agree. */
export const NOTE_LIMIT = 5000;

/**
 * The form in which a text is stored. A blank note is no note, and PostgreSQL refuses the character
 * NUL and halves of an emoji. The editor uses it too, to know whether a text is saved.
 */
export function toNote(text: string): string | null {
  const note = text.replace(/\0/g, "").replace(/\p{Surrogate}/gu, "\ufffd");
  return note.trim() === "" ? null : note;
}

/** The title a note belongs to. */
export interface NoteTitle {
  source: "tmdb" | "anilist";
  id: string;
}
