/** Room for about 80,000 watched episodes and history entries. Checked here and on the server. */
export const MAX_BACKUP_MB = 20;
export const MAX_BACKUP_BYTES = MAX_BACKUP_MB * 1024 * 1024;
export const BACKUP_TOO_LARGE = `This file is larger than ${MAX_BACKUP_MB} MB, so it cannot be restored here.`;
