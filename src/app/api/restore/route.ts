import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE } from "@/lib/auth/errors";
import { readBackupFile } from "@/lib/export/backup-file";
import { BACKUP_TOO_LARGE, MAX_BACKUP_BYTES } from "@/lib/export/limits";
import { previewBackup, restoreBackup } from "@/lib/export/restore-service";
import { readLimited } from "@/lib/security/read-limited";
import { safeLogger } from "@/lib/security/sanitizer";

export const dynamic = "force-dynamic";

const refuse = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Restores a JSON backup. With `?preview` it only reports what the file holds.
 *
 * This is a route rather than a server action because actions accept 1 MB. The proxy does not
 * cover /api, so the session is checked here.
 */
export async function POST(request: Request) {
  let session;
  try {
    session = await auth();
  } catch {
    return refuse(503, SHELF_UNAVAILABLE_MESSAGE);
  }
  const userId = session?.user?.id;
  if (!userId) {
    return refuse(401, "You are signed out. Sign in to restore a backup.");
  }

  // Another site cannot send this type without asking first, and this app never agrees.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return refuse(415, "Send the backup as JSON.");
  }

  const body = await readLimited(request, MAX_BACKUP_BYTES);
  if (!body) return refuse(413, BACKUP_TOO_LARGE);

  const backup = readBackupFile(new TextDecoder().decode(body));
  if (!backup.ok) return refuse(400, backup.error);

  const isPreview = new URL(request.url).searchParams.has("preview");
  try {
    const result = await (isPreview ? previewBackup : restoreBackup)(userId, backup.data);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    safeLogger.error("[Restore] Failed:", error);
    return refuse(
      500,
      isPreview
        ? SHELF_UNAVAILABLE_MESSAGE
        : "The backup could not be restored. It is safe to try again.",
    );
  }
}
