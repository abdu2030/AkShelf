"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { safeLogger } from "@/lib/security/sanitizer";
import type { ShelfTag } from "@/lib/tags/tag";
import { changeTags, readTags } from "@/lib/tags/title-tags";
import { changeTagsSchema, type ChangeTagsInput } from "@/lib/validation/tags";

export type ChangeTagsResult =
  { success: true; tags: ShelfTag[] } | { success: false; error: string };

/** Adds, removes or colours a tag, and returns all tags as they are now. */
export async function changeTagsAction(rawInput: ChangeTagsInput): Promise<ChangeTagsResult> {
  const input = changeTagsSchema.safeParse(rawInput).data;
  if (!input) return { success: false, error: "This cannot be used as a tag." };

  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return { success: false, error: SIGNED_OUT_MESSAGE };

    if (!(await changeTags(userId, input))) {
      const error =
        input.change.type === "add"
          ? "This title is no longer on your shelf. Reload the page."
          : "This tag no longer exists. Reload the page.";
      return { success: false, error };
    }
    // A colour is seen on every title that has the tag.
    revalidatePath("/title/[id]", "page");
    return { success: true, tags: await readTags(userId, input) };
  } catch (error) {
    safeLogger.error("[Tags] Failed to save:", error);
    return { success: false, error: SHELF_UNAVAILABLE_MESSAGE };
  }
}
