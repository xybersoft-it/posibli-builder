import path from 'node:path';

/** The one SQLite file. Shared by the server (B) and the backup module (C). */
export const DB_FILE = 'posibli.db';
export const BACKUP_DIR_NAME = 'backups';
export const SHELL_SETTINGS_FILE = 'shell-settings.json';

export const dbPath = (dataDir: string): string => path.join(dataDir, DB_FILE);
export const backupsDir = (dataDir: string): string => path.join(dataDir, BACKUP_DIR_NAME);
