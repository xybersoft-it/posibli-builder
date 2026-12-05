// Desktop data layer (sub-project A): create/upgrade the one SQLite file both stores live in.
// The Prisma side uses the Postgres-equivalent tables from the generated baseline; the Mongoose shim
// keeps its documents in c_* tables in the same file, so one file is one consistent backup.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export const DB_FILE = "posibli.db";

export interface DesktopMigration { id: string; sql: string }
export interface OpenDatabaseOptions {
  dataDir: string;
  /** Contents of generated/baseline.sql and generated/post-baseline.sql (embedded by the bundler). */
  baselineSql: string;
  postBaselineSql: string;
  /** Ordered, append-only SQL migrations applied after the baseline. */
  migrations?: DesktopMigration[];
}
export interface DatabaseHandle { file: string; applied: string[]; close(): void }

export function openDatabase(opts: OpenDatabaseOptions): DatabaseHandle {
  fs.mkdirSync(opts.dataDir, { recursive: true });
  const file = path.join(opts.dataDir, DB_FILE);
  const db = new Database(file);
  const applied: string[] = [];
  try {
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = FULL"); // a power cut must not lose or corrupt a sale
    db.pragma("busy_timeout = 10000");
    db.pragma("foreign_keys = ON");
    db.exec(`CREATE TABLE IF NOT EXISTS _desktop_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`);
    const done = new Set<string>(db.prepare("SELECT id FROM _desktop_migrations").all().map((r: any) => r.id));
    const record = db.prepare("INSERT INTO _desktop_migrations (id, applied_at) VALUES (?, ?)");
    const steps: DesktopMigration[] = [
      { id: "000-baseline", sql: opts.baselineSql + "\n" + opts.postBaselineSql },
      ...(opts.migrations ?? []),
    ];
    for (const step of steps) {
      if (done.has(step.id)) continue;
      db.transaction(() => { db.exec(step.sql); record.run(step.id, new Date().toISOString()); })();
      applied.push(step.id);
    }
  } finally {
    db.close();
  }
  // The Prisma shim and the Mongoose shim open their own connections to this one file.
  process.env.SHIM_SQL_DB = file;
  process.env.SHIM_DOC_DB = file;
  return { file, applied, close() { /* shim connections close with the process */ } };
}
