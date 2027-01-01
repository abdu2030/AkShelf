"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { safeLogger } from "@/lib/security/sanitizer";
import {
  logRewatchSchema,
  removeRewatchSchema,
  type LogRewatchInput,
  type RemoveRewatchInput,
} from "@/lib/validation/watches";
import { logRewatch, removeRewatch, type LogRewatchResult } from "@/lib/watches/rewatches";

export type RewatchActionResult = { success: true } | { success: false; error: string };

const PROBLEMS: Record<Exclude<LogRewatchResult, "logged">, string> = {
  "not-on-shelf": "This title is no longer on your shelf. Reload the page.",
  "not-watched": "Mark this title as watched first. Then you can log a rewatch.",
  "before-first-watch":
    "This is before your first watch. If that date is wrong, change it under “Edit dates” first.",
};

/** Runs a change for the person who is signed in. It returns what is wrong, if anything is. */
async function change(
  run: (userId: string) => Promise<string | undefined>,
): Promise<RewatchActionResult> {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return { success: false, error: SIGNED_OUT_MESSAGE };

    const error = await run(userId);
    if (error) return { success: false, error };

    revalidatePath("/title/[id]", "page");
    revalidatePath("/library");
    revalidatePath("/history");
    return { success: true };
  } catch (error) {
    safeLogger.error("[Rewatches] Failed to save:", error);
    return { success: false, error: SHELF_UNAVAILABLE_MESSAGE };
  }
}

export async function logRewatchAction(rawInput: LogRewatchInput): Promise<RewatchActionResult> {
  const input = logRewatchSchema.safeParse(rawInput).data;
  if (!input) return { success: false, error: "Check the date and the rating." };

  return change(async (userId) => {
    const result = await logRewatch(userId, input);
    return result === "logged" ? undefined : PROBLEMS[result];
  });
}

export async function removeRewatchAction(
  rawInput: RemoveRewatchInput,
): Promise<RewatchActionResult> {
  const input = removeRewatchSchema.safeParse(rawInput).data;
  if (!input) return { success: false, error: "This rewatch cannot be removed." };

  return change(async (userId) => {
    await removeRewatch(userId, input);
    return undefined;
  });
}
