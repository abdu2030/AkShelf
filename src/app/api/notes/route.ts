import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { saveNote } from "@/lib/notes/save-note";
import { readLimited } from "@/lib/security/read-limited";
import { safeLogger } from "@/lib/security/sanitizer";
import { saveNoteSchema } from "@/lib/validation/notes";

export const dynamic = "force-dynamic";

/** Enough for a note of the longest kind and the ones it may replace. */
const MAX_BYTES = 256 * 1024;

const answer = (status: number, body: object) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

function parse(body: Buffer) {
  try {
    return saveNoteSchema.safeParse(JSON.parse(body.toString("utf8"))).data;
  } catch {
    return undefined;
  }
}

/**
 * Saves the note of a title.
 *
 * This is a route rather than a server action because a browser finishes such a request also when
 * the page is closed, and because an action would render the page again after every pause in
 * typing. The proxy does not cover /api, so the session is checked here.
 */
export async function PUT(request: Request) {
  let session;
  try {
    session = await auth();
  } catch {
    return answer(503, { error: SHELF_UNAVAILABLE_MESSAGE });
  }
  const userId = session?.user?.id;
  if (!userId) return answer(401, { error: SIGNED_OUT_MESSAGE });

  // Another site cannot send this type without asking first, and this app never agrees.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return answer(415, { error: "Send the note as JSON." });
  }
  const body = await readLimited(request, MAX_BYTES);
  if (!body) return answer(413, { error: "This note is too long." });
  const input = parse(body);
  if (!input) return answer(400, { error: "This is not a note." });

  try {
    const result = await saveNote(userId, input);
    // Compared with the time at which a page was read, to tell which of the two is newer.
    const at = Date.now();
    if (result.status === "saved") return answer(200, { at });
    if (result.status === "changed") return answer(409, { at, note: result.note });
    return answer(404, { error: "This title is not on your shelf." });
  } catch (error) {
    safeLogger.error("[Notes] Failed to save:", error);
    return answer(503, { error: SHELF_UNAVAILABLE_MESSAGE });
  }
}
