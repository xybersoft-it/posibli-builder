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
  /** The FROZEN baseline every install starts from (shipped/000-baseline.sql, embedded by the bundler).
   *  It must never change once shipped: an existing install never re-runs it. */
  baselineSql: string;
  postBaselineSql: string;
  /** Ordered, append-only SQL migrations applied after the baseline (data/migrations.ts). */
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
    // Foreign keys stay OFF while migrating: SQLite cannot change a column in place, so a migration
    // rebuilds the table (create new, copy, DROP old, rename), and with foreign keys ON that DROP would
    // run ON DELETE CASCADE on every child row. The pragma is a no-op inside a transaction, so it is set
    // here; integrity is checked with foreign_key_check before each step commits instead.
    db.pragma("foreign_keys = OFF");
    db.exec(`CREATE TABLE IF NOT EXISTS _desktop_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`);
    const done = new Set<string>(db.prepare("SELECT id FROM _desktop_migrations").all().map((r: any) => r.id));
    const record = db.prepare("INSERT INTO _desktop_migrations (id, applied_at) VALUES (?, ?)");
    const steps: DesktopMigration[] = [
      { id: "000-baseline", sql: opts.baselineSql + "\n" + opts.postBaselineSql },
      ...(opts.migrations ?? []),
    ];
    for (const step of steps) {
      if (done.has(step.id)) continue;
      db.transaction(() => {
        db.exec(step.sql);
        const broken = db.prepare("PRAGMA foreign_key_check").all() as Array<{ table: string; parent: string }>;
        if (broken.length) {
          const first = broken[0];
          throw new Error(`migration ${step.id} leaves ${broken.length} broken foreign key(s), e.g. ${first.table} -> ${first.parent}`);
        }
        record.run(step.id, new Date().toISOString());
      })();
      applied.push(step.id);
    }
    db.pragma("foreign_keys = ON");
  } finally {
    db.close();
  }
  // The Prisma shim and the Mongoose shim open their own connections to this one file.
  process.env.SHIM_SQL_DB = file;
  process.env.SHIM_DOC_DB = file;
  return { file, applied, close() { /* shim connections close with the process */ } };
}
