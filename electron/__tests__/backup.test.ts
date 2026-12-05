import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  KEEP_BACKUPS,
  KEEP_PRE_RESTORE,
  backupFileName,
  createBackup,
  csvCell,
  exportEverything,
  isNightlyDue,
  listBackups,
  msUntilNextRun,
  parseBackupName,
  restoreBackup,
  rotateBackups,
  startNightlyScheduler,
} from '../backup';
import { DB_FILE, backupsDir, dbPath } from '../paths';

let dataDir: string;
let live: Database.Database;

function readRows(file: string): string[] {
  const db = new Database(file, { readonly: true });
  try {
    return (db.prepare('SELECT name FROM item ORDER BY id').all() as Array<{ name: string }>).map((r) => r.name);
  } finally {
    db.close();
  }
}

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posibli-backup-'));
  live = new Database(dbPath(dataDir));
  live.pragma('journal_mode = WAL');
  live.exec('CREATE TABLE item (id INTEGER PRIMARY KEY, name TEXT, secret_token TEXT)');
  live.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, passwordHash TEXT)');
  live.prepare('INSERT INTO item (name, secret_token) VALUES (?, ?)').run('coffee', 'abc');
  live.prepare("INSERT INTO users (username, passwordHash) VALUES ('owner', '$2a$hash')").run();
});

afterEach(() => {
  try {
    live.close();
  } catch {
    // already closed by the test
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('DB file name', () => {
  it('is shared from paths.ts', () => {
    expect(DB_FILE).toBe('posibli.db');
    expect(path.basename(dbPath('x'))).toBe('posibli.db');
  });
});

describe('backup names', () => {
  it('round-trips kind and time', () => {
    const d = new Date(2026, 11, 4, 2, 5, 9);
    const name = backupFileName('nightly', d);
    expect(name).toBe('posibli-nightly-20261204-020509.db');
    const parsed = parseBackupName(name)!;
    expect(parsed.kind).toBe('nightly');
    expect(parsed.date.getTime()).toBe(d.getTime());
  });

  it('rejects anything that is not a backup name (path tricks included)', () => {
    expect(parseBackupName('../posibli.db')).toBeNull();
    expect(parseBackupName('posibli-manual-20261204-020509.db\\..\\x')).toBeNull();
    expect(parseBackupName('notes.txt')).toBeNull();
  });
});

describe('createBackup', () => {
  it('copies a live WAL database consistently, including rows still in the -wal file', () => {
    // The writer connection stays open: committed rows may exist only in the WAL.
    expect(fs.existsSync(`${dbPath(dataDir)}-wal`)).toBe(true);
    const info = createBackup(dataDir, 'manual');
    expect(info.path.startsWith(backupsDir(dataDir))).toBe(true);
    expect(readRows(info.path)).toEqual(['coffee']);
    expect(info.sizeBytes).toBeGreaterThan(0);
    // No temp leftovers.
    expect(fs.readdirSync(backupsDir(dataDir)).filter((n) => n.endsWith('.tmp'))).toEqual([]);
  });

  it('gives two backups in the same second distinct files', () => {
    const now = new Date(2026, 0, 2, 3, 4, 5);
    const a = createBackup(dataDir, 'manual', { now });
    const b = createBackup(dataDir, 'manual', { now });
    expect(a.name).not.toBe(b.name);
    expect(listBackups(dataDir)).toHaveLength(2);
    expect(listBackups(dataDir)[0].name).toBe(b.name); // newest first
  });

  it('fails clearly when there is no database yet', () => {
    live.close();
    fs.rmSync(dbPath(dataDir));
    fs.rmSync(`${dbPath(dataDir)}-wal`, { force: true });
    fs.rmSync(`${dbPath(dataDir)}-shm`, { force: true });
    expect(() => createBackup(dataDir, 'manual')).toThrow(/no database/i);
  });
});

describe('rotation', () => {
  it('keeps the newest 14 regular backups', () => {
    for (let day = 1; day <= 20; day += 1) createBackup(dataDir, 'nightly', { now: new Date(2026, 5, day, 2, 0, 0) });
    const left = listBackups(dataDir);
    expect(left).toHaveLength(KEEP_BACKUPS);
    expect(left[0].name).toBe(backupFileName('nightly', new Date(2026, 5, 20, 2, 0, 0)));
    expect(left[left.length - 1].name).toBe(backupFileName('nightly', new Date(2026, 5, 7, 2, 0, 0)));
  });

  it('counts manual and pre-update copies against the same 14', () => {
    for (let i = 1; i <= 8; i += 1) createBackup(dataDir, 'nightly', { now: new Date(2026, 5, i) });
    for (let i = 9; i <= 16; i += 1) createBackup(dataDir, 'manual', { now: new Date(2026, 5, i) });
    expect(listBackups(dataDir)).toHaveLength(KEEP_BACKUPS);
    expect(listBackups(dataDir).filter((b) => b.kind === 'nightly')).toHaveLength(6);
  });

  it('rotates pre-restore safety copies separately and never evicts real backups', () => {
    for (let i = 1; i <= 14; i += 1) createBackup(dataDir, 'nightly', { now: new Date(2026, 5, i) });
    for (let i = 1; i <= 5; i += 1) createBackup(dataDir, 'pre-restore', { now: new Date(2026, 6, i) });
    const all = listBackups(dataDir);
    expect(all.filter((b) => b.kind === 'pre-restore')).toHaveLength(KEEP_PRE_RESTORE);
    expect(all.filter((b) => b.kind === 'nightly')).toHaveLength(14);
  });

  it('ignores files it did not write', () => {
    fs.mkdirSync(backupsDir(dataDir), { recursive: true });
    fs.writeFileSync(path.join(backupsDir(dataDir), 'holiday-photos.db'), 'x');
    for (let i = 1; i <= 16; i += 1) createBackup(dataDir, 'manual', { now: new Date(2026, 5, i) });
    expect(rotateBackups(dataDir)).toEqual([]);
    expect(fs.existsSync(path.join(backupsDir(dataDir), 'holiday-photos.db'))).toBe(true);
  });
});

describe('restore', () => {
  function hooks(onStart?: () => void) {
    const calls: string[] = [];
    return {
      calls,
      stopServer: async () => {
        calls.push('stop');
        live.close();
      },
      startServer: async () => {
        calls.push('start');
        onStart?.();
      },
    };
  }

  it('stops the server, swaps the file, drops stale WAL, keeps a pre-restore copy, restarts', async () => {
    const backup = createBackup(dataDir, 'manual', { now: new Date(2026, 5, 1) });
    live.prepare("INSERT INTO item (name) VALUES ('tea')").run(); // newer than the backup
    const h = hooks();
    await restoreBackup(dataDir, backup.name, h, { now: new Date(2026, 5, 2) });

    expect(h.calls).toEqual(['stop', 'start']);
    expect(readRows(dbPath(dataDir))).toEqual(['coffee']);
    expect(fs.existsSync(`${dbPath(dataDir)}-wal`)).toBe(false);
    const safety = listBackups(dataDir).find((b) => b.kind === 'pre-restore')!;
    expect(readRows(safety.path)).toEqual(['coffee', 'tea']); // what was replaced is recoverable
  });

  it('puts the previous database back if the server will not start on the restored file', async () => {
    const backup = createBackup(dataDir, 'manual', { now: new Date(2026, 5, 1) });
    live.prepare("INSERT INTO item (name) VALUES ('tea')").run();
    let starts = 0;
    const h = hooks(() => {
      starts += 1;
      if (starts === 1) throw new Error('schema too new');
    });
    await expect(restoreBackup(dataDir, backup.name, h)).rejects.toThrow('schema too new');
    expect(h.calls).toEqual(['stop', 'start', 'start']);
    expect(readRows(dbPath(dataDir))).toEqual(['coffee', 'tea']);
  });

  it('refuses names outside the backups folder and corrupt backups, without stopping the server', async () => {
    const h = hooks();
    await expect(restoreBackup(dataDir, '..\\..\\posibli.db', h)).rejects.toThrow(/not a Posibli backup/);
    await expect(restoreBackup(dataDir, 'posibli-manual-20260101-000000.db', h)).rejects.toThrow(/no longer exists/);
    fs.mkdirSync(backupsDir(dataDir), { recursive: true });
    fs.writeFileSync(path.join(backupsDir(dataDir), 'posibli-manual-20260102-000000.db'), 'this is not sqlite at all');
    await expect(restoreBackup(dataDir, 'posibli-manual-20260102-000000.db', h)).rejects.toThrow();
    expect(h.calls).toEqual([]);
    expect(readRows(dbPath(dataDir))).toEqual(['coffee']);
  });
});

describe('export everything', () => {
  it('writes a database copy and one CSV per table, hiding secret columns, with the server running', () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'posibli-export-'));
    try {
      const out = exportEverything(dataDir, parent, new Date(2026, 11, 4, 10, 0, 0));
      expect(path.basename(out.dir)).toBe('Posibli-export-20261204-100000');
      expect(readRows(out.databaseFile)).toEqual(['coffee']);
      expect(out.tables).toEqual([
        { name: 'item', rows: 1 },
        { name: 'users', rows: 1 },
      ]);
      const items = fs.readFileSync(path.join(out.dir, 'csv', 'item.csv'), 'utf8');
      expect(items).toContain('id,name,secret_token');
      expect(items).toContain('coffee,[hidden]');
      expect(items).not.toContain('abc');
      expect(fs.readFileSync(path.join(out.dir, 'csv', 'users.csv'), 'utf8')).not.toContain('$2a$hash');
      expect(fs.existsSync(path.join(out.dir, 'README.txt'))).toBe(true);
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });

  it('escapes CSV cells', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(12.5)).toBe('12.5');
  });
});

describe('scheduling', () => {
  it('computes the wait until 02:00 local time', () => {
    expect(msUntilNextRun(new Date(2026, 5, 1, 1, 0, 0))).toBe(60 * 60 * 1000);
    expect(msUntilNextRun(new Date(2026, 5, 1, 2, 0, 0))).toBe(24 * 60 * 60 * 1000); // exactly now -> tomorrow
    const afternoon = new Date(2026, 5, 1, 14, 0, 0);
    expect(new Date(afternoon.getTime() + msUntilNextRun(afternoon)).getHours()).toBe(2);
  });

  it('is due when never run, malformed, or over a day old', () => {
    const now = new Date(2026, 5, 2, 9, 0, 0);
    expect(isNightlyDue(undefined, now)).toBe(true);
    expect(isNightlyDue('garbage', now)).toBe(true);
    expect(isNightlyDue(new Date(2026, 5, 1, 8, 0, 0).toISOString(), now)).toBe(true);
    expect(isNightlyDue(new Date(2026, 5, 1, 10, 0, 0).toISOString(), now)).toBe(false);
  });

  it('catches up on start when overdue, arms the 02:00 timer, and survives a failing run', async () => {
    const now = new Date(2026, 5, 2, 9, 0, 0);
    let runs = 0;
    const timers: Array<{ fn: () => void; ms: number }> = [];
    const s = startNightlyScheduler({
      run: () => {
        runs += 1;
        if (runs === 2) throw new Error('disk full');
      },
      getLastRunAt: () => undefined,
      now: () => now,
      setTimer: (fn, ms) => {
        timers.push({ fn, ms });
        return {};
      },
      clearTimer: () => {},
    });
    expect(await s.ranCatchUp).toBe(true);
    expect(runs).toBe(1);
    expect(timers).toHaveLength(1);
    expect(timers[0].ms).toBe(msUntilNextRun(now));
    timers[0].fn(); // the failing night
    await new Promise((r) => setTimeout(r, 0));
    expect(runs).toBe(2);
    expect(timers).toHaveLength(2); // still re-armed
    s.stop();
  });

  it('does not catch up when a recent backup exists', async () => {
    const now = new Date(2026, 5, 2, 9, 0, 0);
    let runs = 0;
    const s = startNightlyScheduler({
      run: () => void (runs += 1),
      getLastRunAt: () => new Date(2026, 5, 2, 2, 0, 0).toISOString(),
      now: () => now,
      setTimer: () => ({}),
      clearTimer: () => {},
    });
    expect(await s.ranCatchUp).toBe(false);
    expect(runs).toBe(0);
    s.stop();
  });
});
