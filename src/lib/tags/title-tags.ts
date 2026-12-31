import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import type { ChangeTagsInput, TaggedTitle } from "@/lib/validation/tags";
import { sortTags, TAG_COLORS, type LibraryTag, type ShelfTag, type TagColor } from "./tag";

const toColor = (color: string | null): TagColor | null =>
  TAG_COLORS.find((known) => known === color) ?? null;

/**
 * Every tag that is in use, and whether this title has it.
 *
 * A tag that is on no title any more stays in the table, but is not listed. When it is added again
 * it has its colour back.
 */
export async function readTags(userId: string, { source, id }: TaggedTitle): Promise<ShelfTag[]> {
  const rows = await withDbRetry(
    () => prisma.$queryRaw<Array<Omit<ShelfTag, "color"> & { color: string | null }>>`
      SELECT "tags"."name", "tags"."color", count(*)::int AS "uses",
        bool_or("titles"."external_source" = ${source} AND "titles"."external_id" = ${id})
          AS "isOnTitle"
      FROM "tags"
      JOIN "title_tags" ON "title_tags"."tag_id" = "tags"."id"
      JOIN "titles" ON "titles"."id" = "title_tags"."title_id"
      WHERE "tags"."user_id" = ${userId}
      GROUP BY "tags"."id"`,
    { label: "readTags" },
  );
  return sortTags(rows.map((row) => ({ ...row, color: toColor(row.color) })));
}

/** Every tag that is in use with its titles, the most used ones first. */
export async function readLibraryTags(userId: string): Promise<LibraryTag[]> {
  const rows = await withDbRetry(
    () => prisma.$queryRaw<Array<{ name: string; color: string | null; titleIds: string[] }>>`
      SELECT "tags"."name", "tags"."color", array_agg("title_tags"."title_id") AS "titleIds"
      FROM "tags" JOIN "title_tags" ON "title_tags"."tag_id" = "tags"."id"
      WHERE "tags"."user_id" = ${userId}
      GROUP BY "tags"."id"`,
    { label: "readLibraryTags" },
  );
  return sortTags(rows)
    .sort((a, b) => b.titleIds.length - a.titleIds.length)
    .map(({ name, color, titleIds }) => ({
      name,
      color: toColor(color),
      itemIds: titleIds.map((id) => `db-${id}`),
    }));
}

/**
 * Changes the tags of a title. Doing the same twice is the same as doing it once.
 *
 * In SQL, because the names are unique without regard to upper and lower case, which Prisma cannot
 * use to find a row.
 *
 * @returns `false` if there is no such title on the shelf, or no such tag.
 */
export async function changeTags(
  userId: string,
  { source, id, change }: ChangeTagsInput,
): Promise<boolean> {
  return withDbRetry(
    async () => {
      if (change.type === "color") {
        const colored = await prisma.$executeRaw`
          UPDATE "tags" SET "color" = ${change.color}
          WHERE "user_id" = ${userId} AND lower("name") = lower(${change.name})`;
        return colored > 0;
      }

      if (change.type === "remove") {
        await prisma.$executeRaw`
          DELETE FROM "title_tags" USING "tags", "titles"
          WHERE "title_tags"."user_id" = ${userId}
            AND "tags"."id" = "title_tags"."tag_id" AND lower("tags"."name") = lower(${change.name})
            AND "titles"."id" = "title_tags"."title_id"
            AND "titles"."external_source" = ${source} AND "titles"."external_id" = ${id}`;
        return true;
      }

      // One statement, so that two tabs that add the same new tag end up with one.
      // A tag that is in use keeps its spelling, and one that is not takes the new one.
      const added = await prisma.$queryRaw<unknown[]>`
        WITH "entry" AS (
          SELECT "user_titles"."user_id", "user_titles"."title_id" FROM "user_titles"
          JOIN "titles" ON "titles"."id" = "user_titles"."title_id"
          WHERE "user_titles"."user_id" = ${userId}
            AND "titles"."external_source" = ${source} AND "titles"."external_id" = ${id}
        ), "tag" AS (
          INSERT INTO "tags" ("id", "user_id", "name")
          SELECT ${randomUUID()}, "user_id", ${change.name} FROM "entry"
          ON CONFLICT ("user_id", lower("name")) DO UPDATE SET "name" = CASE
            WHEN EXISTS (SELECT FROM "title_tags" WHERE "tag_id" = "tags"."id") THEN "tags"."name"
            ELSE excluded."name" END
          RETURNING "id"
        ), "link" AS (
          INSERT INTO "title_tags" ("user_id", "title_id", "tag_id")
          SELECT "entry"."user_id", "entry"."title_id", "tag"."id" FROM "entry", "tag"
          ON CONFLICT DO NOTHING
        )
        SELECT "id" FROM "tag"`;
      return added.length > 0;
    },
    { label: "changeTags" },
  );
}
