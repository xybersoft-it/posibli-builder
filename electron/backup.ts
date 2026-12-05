import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { BACKUP_DIR_NAME, DB_FILE, backupsDir, dbPath } from './paths';

/**
 * Backups of the single SQLite file.
 *
 * Copies are taken with `VACUUM INTO`, which writes a consistent snapshot of a
 * live WAL database from one read transaction (a plain file copy of a WAL
 * database can miss committed rows that still sit in the -wal file, and
 * better-sqlite3's incremental backup() restarts whenever another connection
 * writes mid-copy). The cost is that the call is synchronous: it blocks this
 * process for the time it takes to write the file (well under a second for a
 * typical shop database).
 *
 * Everything here works on the files directly, never through the HTTP server,
 * so Back up now / Restore / Export keep working when the license is read-only.
 */

export type BackupKind = 'nightly' | 'manual' | 'pre-update' | 'pre-restore';

/** Newest N of nightly + manual + pre-update copies are kept. */
export const KEEP_BACKUPS = 14;
/** Safety copies taken just before a restore are rotated separately so they cannot push real backups out. */
export const KEEP_PRE_RESTORE = 3;

const REGULAR_KINDS: BackupKind[] = ['nightly', 'manual', 'pre-update'];
const NAME_RE = /^posibli-(nightly|manual|pre-update|pre-restore)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(\d+))?\.db$/;

export interface BackupInfo {
  name: string;
  path: string;
  kind: BackupKind;
  /** Local time encoded in the file name, as ISO-8601 (UTC). */
  createdAt: string;
  sizeBytes: number;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function backupFileName(kind: BackupKind, date: Date, suffix = 0): string {
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `posibli-${kind}-${stamp}${suffix > 0 ? `-${suffix}` : ''}.db`;
}

export function parseBackupName(name: string): { kind: BackupKind; date: Date; suffix: number } | null {
  const m = NAME_RE.exec(name);
  if (!m) return null;
  const [, kind, y, mo, d, h, mi, s, suffix] = m;
  return { kind: kind as BackupKind, date: new Date(+y, +mo - 1, +d, +h, +mi, +s), suffix: suffix ? +suffix : 0 };
}

/** All backups in <dataDir>/backups, newest first. Files that are not ours are ignored. */
export function listBackups(dataDir: string): BackupInfo[] {
  const dir = backupsDir(dataDir);
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const out: Array<BackupInfo & { suffix: number }> = [];
  for (const name of names) {
    const parsed = parseBackupName(name);
    if (!parsed) continue;
    const full = path.join(dir, name);
    let size = 0;
    try {
      size = fs.statSync(full).size;
    } catch {
      continue;
    }
    out.push({ name, path: full, kind: parsed.kind, createdAt: parsed.date.toISOString(), sizeBytes: size, suffix: parsed.suffix });
  }
  out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.suffix - a.suffix);
  return out.map(({ suffix: _s, ...info }) => info);
}

/** Deletes backups beyond the retention limits. Returns the names removed. */
export function rotateBackups(dataDir: string, keep = KEEP_BACKUPS, keepPreRestore = KEEP_PRE_RESTORE): string[] {
  const all = listBackups(dataDir);
  const regular = all.filter((b) => REGULAR_KINDS.includes(b.kind));
  const safety = all.filter((b) => b.kind === 'pre-restore');
  const doomed = [...regular.slice(keep), ...safety.slice(keepPreRestore)];
  for (const b of doomed) fs.rmSync(b.path, { force: true });
  return doomed.map((b) => b.name);
}

const sqlString = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Writes a consistent snapshot of `source` to `dest` (which must not exist), atomically (temp file, then rename). */
export function snapshotDatabase(source: string, dest: string): void {
  const tmp = `${dest}.tmp`;
  fs.rmSync(tmp, { force: true });
  const db = new Database(source, { readonly: true, fileMustExist: true });
  try {
    db.exec(`VACUUM INTO ${sqlString(tmp)}`);
  } finally {
    db.close();
  }
  try {
    assertIntegrity(tmp);
    fs.renameSync(tmp, dest);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/** Throws if the file is not a healthy SQLite database. */
export function assertIntegrity(file: string): void {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const rows = db.pragma('quick_check') as Array<{ quick_check: string }>;
    if (rows.length !== 1 || rows[0].quick_check !== 'ok') {
      throw new Error(`Backup failed its integrity check: ${rows.map((r) => r.quick_check).join('; ')}`);
    }
  } finally {
    db.close();
  }
}

export interface CreateBackupOptions {
  now?: Date;
  keep?: number;
}

export function createBackup(dataDir: string, kind: BackupKind, opts: CreateBackupOptions = {}): BackupInfo {
  const source = dbPath(dataDir);
  if (!fs.existsSync(source)) throw new Error('There is no database to back up yet.');
  const dir = backupsDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const now = opts.now ?? new Date();
  let suffix = 0;
  let name = backupFileName(kind, now);
  while (fs.existsSync(path.join(dir, name))) name = backupFileName(kind, now, (suffix += 1));
  const dest = path.join(dir, name);
  snapshotDatabase(source, dest);
  rotateBackups(dataDir, opts.keep ?? KEEP_BACKUPS);
  const parsed = parseBackupName(name)!;
  return { name, path: dest, kind, createdAt: parsed.date.toISOString(), sizeBytes: fs.statSync(dest).size };
}

// ── Restore ───────────────────────────────────────────────────────────────────

export interface RestoreHooks {
  /** Close the server (and with it the database handle). */
  stopServer(): Promise<void>;
  /** Start it again on the same data dir. */
  startServer(): Promise<void>;
}

/**
 * Replaces the live database with a backup: stops the server, keeps a
 * "pre-restore" copy of what is being replaced, swaps the file, starts the
 * server. If the server will not start on the restored file, the previous
 * database is put back and started again, and the original error is rethrown.
 */
export async function restoreBackup(
  dataDir: string,
  backupName: string,
  hooks: RestoreHooks,
  opts: { now?: Date } = {},
): Promise<void> {
  if (!parseBackupName(backupName)) throw new Error('That is not a Posibli backup file.');
  const source = path.join(backupsDir(dataDir), backupName); // name is validated: no separators possible
  if (!fs.existsSync(source)) throw new Error('That backup no longer exists.');
  assertIntegrity(source);

  const live = dbPath(dataDir);
  await hooks.stopServer();

  // Safety copy of what is about to be replaced. A damaged live database (often the reason for restoring)
  // cannot be snapshotted, so fall back to copying the raw file.
  let safety: string | null = null;
  if (fs.existsSync(live)) {
    try {
      safety = createBackup(dataDir, 'pre-restore', { now: opts.now }).path;
    } catch {
      const dir = backupsDir(dataDir);
      fs.mkdirSync(dir, { recursive: true });
      safety = path.join(dir, backupFileName('pre-restore', opts.now ?? new Date()));
      fs.copyFileSync(live, safety);
    }
  }

  try {
    replaceDatabaseFile(dataDir, source);
    await hooks.startServer();
  } catch (err) {
    if (safety) {
      try {
        replaceDatabaseFile(dataDir, safety);
        await hooks.startServer();
      } catch {
        // Nothing more can be done; the pre-restore copy is still on disk for a manual restore.
      }
    }
    throw err;
  }
}

function replaceDatabaseFile(dataDir: string, from: string): void {
  const live = dbPath(dataDir);
  const tmp = `${live}.restore.tmp`;
  fs.copyFileSync(from, tmp);
  // A stale WAL from the old database must never be replayed onto the restored file.
  fs.rmSync(`${live}-wal`, { force: true });
  fs.rmSync(`${live}-shm`, { force: true });
  fs.renameSync(tmp, live);
}

// ── Export everything ─────────────────────────────────────────────────────────

const SENSITIVE_COLUMN = /pass(word)?|secret|token|api[_-]?key/i;

export function csvCell(value: unknown, redact = false): string {
  if (value === null || value === undefined) return '';
  if (redact) return '[hidden]';
  const text = Buffer.isBuffer(value) ? `<${value.length} bytes>` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export interface ExportResult {
  dir: string;
  databaseFile: string;
  tables: Array<{ name: string; rows: number }>;
}

/**
 * Writes everything the store owns into `<parentDir>/Posibli-export-<timestamp>/`:
 * a complete copy of the database and one CSV per table (opens in Excel).
 * Works with the server stopped, running, or locked read-only by the license.
 * The .db copy is complete, including password hashes: keep it private. The
 * CSV files hide password, secret and token columns.
 */
export function exportEverything(dataDir: string, parentDir: string, now: Date = new Date()): ExportResult {
  const source = dbPath(dataDir);
  if (!fs.existsSync(source)) throw new Error('There is no data to export yet.');
  const stamp = backupFileName('manual', now).slice('posibli-manual-'.length, -'.db'.length);
  const dir = path.join(parentDir, `Posibli-export-${stamp}`);
  fs.mkdirSync(path.join(dir, 'csv'), { recursive: true });

  const databaseFile = path.join(dir, DB_FILE);
  snapshotDatabase(source, databaseFile);

  const tables: ExportResult['tables'] = [];
  const db = new Database(databaseFile, { readonly: true, fileMustExist: true });
  try {
    const names = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>
    ).map((r) => r.name);
    for (const name of names) {
      const quoted = `"${name.replace(/"/g, '""')}"`;
      const columns = (db.prepare(`PRAGMA table_info(${quoted})`).all() as Array<{ name: string }>).map((c) => c.name);
      const redacted = columns.map((c) => SENSITIVE_COLUMN.test(c));
      const fd = fs.openSync(path.join(dir, 'csv', `${name.replace(/[^\w.-]/g, '_')}.csv`), 'w');
      let rows = 0;
      try {
        fs.writeSync(fd, `﻿${columns.map((c) => csvCell(c)).join(',')}\r\n`);
        for (const row of db.prepare(`SELECT * FROM ${quoted}`).iterate() as Iterable<Record<string, unknown>>) {
          fs.writeSync(fd, `${columns.map((c, i) => csvCell(row[c], redacted[i])).join(',')}\r\n`);
          rows += 1;
        }
      } finally {
        fs.closeSync(fd);
      }
      tables.push({ name, rows });
    }
  } finally {
    db.close();
  }

  fs.writeFileSync(
    path.join(dir, 'README.txt'),
    [
      'POSIBLI DATA EXPORT',
      `Created: ${now.toString()}`,
      '',
      `${DB_FILE}   A complete copy of the database. Keep it private: it contains staff logins.`,
      'csv\\         One spreadsheet file per kind of record. Password columns are hidden.',
      '',
    ].join('\r\n'),
    'utf8',
  );
  return { dir, databaseFile, tables };
}

// ── Scheduling ────────────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;
export const NIGHTLY_HOUR = 2;

/** Milliseconds from `now` to the next `hour`:00 local time (strictly in the future). */
export function msUntilNextRun(now: Date, hour = NIGHTLY_HOUR): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

/** A shop PC is often off at 02:00, so on start a nightly backup is taken if the last one is over a day old. */
export function isNightlyDue(lastAtIso: string | undefined, now: Date): boolean {
  if (!lastAtIso) return true;
  const last = Date.parse(lastAtIso);
  return Number.isNaN(last) || now.getTime() - last >= DAY_MS;
}

export interface SchedulerOptions {
  run(): void | Promise<void>;
  getLastRunAt(): string | undefined;
  now?: () => Date;
  hour?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Runs `run` now if overdue, then every night at 02:00 local. Returns a stop function. */
export function startNightlyScheduler(opts: SchedulerOptions): { stop(): void; ranCatchUp: Promise<boolean> } {
  const now = opts.now ?? (() => new Date());
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as NodeJS.Timeout));
  let handle: unknown;
  let stopped = false;

  const arm = () => {
    if (stopped) return;
    handle = setTimer(async () => {
      try {
        await opts.run();
      } catch {
        // The caller logs; a failed night must not stop tomorrow's.
      }
      arm();
    }, msUntilNextRun(now(), opts.hour));
    (handle as { unref?: () => void } | undefined)?.unref?.();
  };

  const catchUp = (async () => {
    if (!isNightlyDue(opts.getLastRunAt(), now())) return false;
    try {
      await opts.run();
    } catch {
      // see above
    }
    return true;
  })();
  arm();
  return {
    ranCatchUp: catchUp,
    stop() {
      stopped = true;
      if (handle !== undefined) clearTimer(handle);
    },
  };
}

export { BACKUP_DIR_NAME };
