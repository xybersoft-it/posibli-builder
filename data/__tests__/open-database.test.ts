// openDatabase applies the baseline and migrations the way an installed app upgrades.
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, type DesktopMigration } from "../open-database";

const baseline = `
  CREATE TABLE parent (id TEXT PRIMARY KEY, name TEXT);
  CREATE TABLE child (id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parent(id) ON DELETE CASCADE);
`;
// What Prisma emits to change a column on SQLite: rebuild the table.
const rebuildParent: DesktopMigration = {
  id: "002-parent-name-required",
  sql: `
    PRAGMA defer_foreign_keys=ON; PRAGMA foreign_keys=OFF;
    CREATE TABLE new_parent (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '');
    INSERT INTO new_parent (id, name) SELECT id, coalesce(name, '') FROM parent;
    DROP TABLE parent;
    ALTER TABLE new_parent RENAME TO parent;
    PRAGMA foreign_keys=ON; PRAGMA defer_foreign_keys=OFF;
  `,
};

const dirs: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "posibli-db-")); dirs.push(d); return d; };
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

describe("openDatabase migrations", () => {
  it("rebuilding a parent table keeps the child rows (no ON DELETE CASCADE during migration)", () => {
    const dataDir = tmp();
    openDatabase({ dataDir, baselineSql: baseline, postBaselineSql: "" });
    const db = new Database(path.join(dataDir, "posibli.db"));
    db.exec(`INSERT INTO parent VALUES ('p', NULL); INSERT INTO child VALUES ('c1', 'p'), ('c2', 'p');`);
    db.close();

    const r = openDatabase({ dataDir, baselineSql: baseline, postBaselineSql: "", migrations: [rebuildParent] });
    expect(r.applied).toEqual(["002-parent-name-required"]);
    const after = new Database(path.join(dataDir, "posibli.db"));
    expect(after.prepare("SELECT count(*) AS n FROM child").get()).toEqual({ n: 2 });
    expect(after.prepare("SELECT name FROM parent").get()).toEqual({ name: "" });
    after.close();
  });

  it("rolls back a migration that leaves broken foreign keys, and does not record it", () => {
    const dataDir = tmp();
    openDatabase({ dataDir, baselineSql: baseline, postBaselineSql: "" });
    const db = new Database(path.join(dataDir, "posibli.db"));
    db.exec(`INSERT INTO parent VALUES ('p', 'x'); INSERT INTO child VALUES ('c1', 'p');`);
    db.close();

    const orphaning: DesktopMigration = { id: "002-bad", sql: `DELETE FROM parent; CREATE TABLE extra (id TEXT);` };
    expect(() => openDatabase({ dataDir, baselineSql: baseline, postBaselineSql: "", migrations: [orphaning] }))
      .toThrow(/002-bad leaves 1 broken foreign key/);
    const after = new Database(path.join(dataDir, "posibli.db"));
    expect(after.prepare("SELECT count(*) AS n FROM parent").get()).toEqual({ n: 1 });
    expect(after.prepare(`SELECT count(*) AS n FROM sqlite_master WHERE name = 'extra'`).get()).toEqual({ n: 0 });
    expect(after.prepare(`SELECT id FROM _desktop_migrations`).all()).toEqual([{ id: "000-baseline" }]);
    after.close();
  });

  it("skips steps already applied", () => {
    const dataDir = tmp();
    openDatabase({ dataDir, baselineSql: baseline, postBaselineSql: "", migrations: [rebuildParent] });
    const again = openDatabase({ dataDir, baselineSql: baseline, postBaselineSql: "", migrations: [rebuildParent] });
    expect(again.applied).toEqual([]);
  });
});
