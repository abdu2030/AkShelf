import { BACKUP_VERSION, ExportDataJson, exportBackupSchema } from "./types";

export type BackupFile = { ok: true; data: ExportDataJson } | { ok: false; error: string };

/** Reads the text of a backup file, or explains to the owner why it cannot be used. */
export function readBackupFile(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file cannot be read. It may be damaged or not a backup." };
  }

  const { app, schemaVersion } = (raw ?? {}) as { app?: unknown; schemaVersion?: unknown };
  if (app !== "AkShelf") {
    return {
      ok: false,
      error: "This is not an AkShelf backup. Choose a file that you saved with Export JSON.",
    };
  }
  if (typeof schemaVersion === "number" && schemaVersion > BACKUP_VERSION) {
    return {
      ok: false,
      error: "This backup comes from a newer version of AkShelf. Update the app first.",
    };
  }

  const result = exportBackupSchema.safeParse(raw);
  if (!result.success) {
    const where = result.error.issues[0].path.join(".") || "the file";
    return { ok: false, error: `This backup is damaged and cannot be restored (at ${where}).` };
  }
  return { ok: true, data: result.data };
}
