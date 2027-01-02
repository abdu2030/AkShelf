"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { safeLogger } from "@/lib/security/sanitizer";

const inputSchema = z.object({
  titleId: z.string().min(1).max(100),
  /** Null takes it back. */
  season: z.number().int().min(1).max(10_000).nullable(),
});

/** No longer offers to go on with a finished series, until a season after this one comes out. */
export async function skipSeasonAction(
  input: z.input<typeof inputSchema>,
): Promise<{ success: boolean; error?: string }> {
  const { data, error } = inputSchema.safeParse(input);
  if (error) return { success: false, error: "That season is unknown." };
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return { success: false, error: SIGNED_OUT_MESSAGE };
    // In SQL, because Prisma would also set "updated_at", which is the order of the library.
    await prisma.$executeRaw`
      UPDATE user_titles SET skipped_season = ${data.season}
      WHERE user_id = ${userId} AND title_id = ${data.titleId}`;
  } catch (error) {
    safeLogger.error("[NewSeasons] A season could not be skipped:", error);
    return { success: false, error: SHELF_UNAVAILABLE_MESSAGE };
  }
  refresh();
  return { success: true };
}
