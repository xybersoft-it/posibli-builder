// Creates the SQLite files the shim runs on, once per vitest run.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
const dir = path.resolve(import.meta.dirname, "generated");
export const SQL_DB = path.join(dir, "slice-sql.db"), DOC_DB = path.join(dir, "slice-doc.db");
export default function setup() {
  for (const f of [SQL_DB, DOC_DB]) for (const s of ["", "-wal", "-shm"]) fs.rmSync(f + s, { force: true });
  const db = new Database(SQL_DB); db.pragma("journal_mode = WAL");
  db.exec(fs.readFileSync(path.join(dir, "baseline.sql"), "utf8")); db.exec(fs.readFileSync(path.join(dir, "post-baseline.sql"), "utf8")); db.close();
}
