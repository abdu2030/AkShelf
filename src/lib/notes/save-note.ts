import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { SaveNoteInput } from "@/lib/validation/notes";

export type SaveNoteResult =
  | { status: "saved" }
  /** Another tab or device changed it. `note` is what it says now. */
  | { status: "changed"; note: string | null }
  | { status: "not-on-shelf" };

/**
 * Saves a note, but only over a text that the sender knows. Otherwise two tabs would silently
 * overwrite each other.
 *
 * In SQL, because Prisma would set `updated_at` as well: the library sorts by it, and a title
 * without a watch date would look as if it was watched just now.
 */
export async function saveNote(
  userId: string,
  { source, id, note, from }: SaveNoteInput,
): Promise<SaveNoteResult> {
  // The new text too: a request whose answer got lost is sent again.
  const known = [...from, note];
  const texts = known.filter((text) => text !== null);

  return withDbRetry(
    async () => {
      const saved = await prisma.$executeRaw`
        UPDATE "user_titles" SET "note" = ${note}
        WHERE "user_id" = ${userId}
          AND "title_id" = (
            SELECT "id" FROM "titles" WHERE "external_source" = ${source} AND "external_id" = ${id}
          )
          AND ("note" = ANY(${texts}::text[]) OR ("note" IS NULL AND ${known.includes(null)}))`;
      if (saved > 0) return { status: "saved" };

      const entry = await prisma.userTitle.findFirst({
        where: { userId, title: { externalSource: source, externalId: id } },
        select: { note: true },
      });
      return entry ? { status: "changed", note: entry.note } : { status: "not-on-shelf" };
    },
    { label: "saveNote" },
  );
}
