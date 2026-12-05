// Fails the build when an installed database could not be upgraded to the current schema.
//   npx tsx data/gen/check-migrations.mjs                 check (desktop:check:migrations, part of desktop:build:app)
//   npx tsx data/gen/check-migrations.mjs --write <name>  write the missing migration (desktop:migration:new)
//
// An install runs 000-baseline once, then each new entry of DESKTOP_MIGRATIONS. So the database of every
// install, fresh or upgraded, is   shipped/000-baseline.sql + DESKTOP_MIGRATIONS.
// That must match what the current prisma/schema.prisma generates (generated/baseline.sql +
// post-baseline.sql): same tables, columns, indexes, foreign keys and triggers. Tables only the
// migrations create (_desktop_*) are desktop-only and not compared. Mongoose documents live in c_*
// tables the shim creates on demand, so they need no migrations.
// Needs `npm run desktop:generate` first. Runs under tsx because data/migrations.ts is TypeScript.
import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(dataDir, ...p);
const gen = at("generated");
const fail = (msg) => { console.error(`[check:migrations] ${msg}`); process.exit(1); };

const writeIdx = process.argv.indexOf("--write");
const writeName = writeIdx > 0 ? process.argv[writeIdx + 1] : undefined;
if (writeIdx > 0 && !/^[a-z0-9][a-z0-9-]*$/.test(writeName ?? "")) fail("usage: --write <name>, lower-case letters, digits and dashes");

for (const f of ["baseline.sql", "post-baseline.sql", "schema.prisma"]) {
  if (!fs.existsSync(path.join(gen, f))) fail(`data/generated/${f} is missing: run \`npm run desktop:generate\` first`);
}
const { DESKTOP_MIGRATIONS: migrations } = await import(pathToFileURL(at("migrations.ts")).href);

// Migration ids are the keys in _desktop_migrations: a duplicate would be silently skipped.
const seen = new Set();
for (const m of migrations) {
  if (!m?.id || typeof m.sql !== "string") fail(`malformed migration entry: ${JSON.stringify(m)?.slice(0, 80)}`);
  if (m.id === "000-baseline" || seen.has(m.id)) fail(`duplicate migration id "${m.id}"`);
  seen.add(m.id);
}

const read = (f) => fs.readFileSync(f, "utf8");
const shipped = read(at("shipped/000-baseline.sql"));
const target = read(path.join(gen, "baseline.sql")) + "\n" + read(path.join(gen, "post-baseline.sql"));

// Same order and pragmas as open-database.ts.
function build(file, sqls) {
  const db = new Database(file);
  db.pragma("foreign_keys = OFF");
  for (const [label, sql] of sqls) {
    try { db.exec(sql); } catch (e) { db.close(); fail(`${label} does not apply: ${e.message}`); }
  }
  return db;
}
const installedSteps = () => [["shipped/000-baseline.sql", shipped], ...migrations.map((m) => [`migration ${m.id}`, m.sql])];

// A comparable description of a schema: table -> { columns, indexes, fks }, plus triggers.
function describe(db) {
  const q = (sql, ...a) => db.prepare(sql).all(...a);
  const tables = {};
  for (const { name } of q(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)) {
    const t = JSON.stringify(name).slice(1, -1).replaceAll("'", "''");
    const columns = {};
    for (const c of q(`PRAGMA table_xinfo('${t}')`)) {
      columns[c.name] = `${c.type || "(none)"}${c.notnull ? " NOT NULL" : ""}${c.pk ? ` PK${c.pk}` : ""}${c.dflt_value != null ? ` DEFAULT ${c.dflt_value}` : ""}${c.hidden ? " GENERATED" : ""}`;
    }
    const indexes = {};
    for (const ix of q(`PRAGMA index_list('${t}')`)) {
      const cols = q(`PRAGMA index_info('${ix.name.replaceAll("'", "''")}')`).map((c) => c.name).join(", ");
      // Auto indexes (UNIQUE / PRIMARY KEY constraints) are named by position, so key them by content.
      const key = ix.origin === "c" ? ix.name : `${ix.origin === "pk" ? "primary key" : "unique constraint"} (${cols})`;
      indexes[key] = `${ix.unique ? "UNIQUE " : ""}(${cols})${ix.partial ? " partial" : ""}`;
    }
    const fks = {};
    for (const f of q(`PRAGMA foreign_key_list('${t}')`)) {
      const k = `${f.id}`;
      fks[k] ??= { from: [], to: [], table: f.table, onUpdate: f.on_update, onDelete: f.on_delete };
      fks[k].from.push(f.from); fks[k].to.push(f.to);
    }
    tables[name] = {
      columns, indexes,
      fks: Object.fromEntries(Object.values(fks).map((f) => [`(${f.from.join(", ")}) -> ${f.table}(${f.to.join(", ")})`, `ON UPDATE ${f.onUpdate} ON DELETE ${f.onDelete}`])),
    };
  }
  const norm = (s) => s.replace(/\s+/g, " ").replace(/IF NOT EXISTS /i, "").trim();
  const triggers = Object.fromEntries(q(`SELECT name, sql FROM sqlite_master WHERE type = 'trigger'`).map((r) => [r.name, norm(r.sql)]));
  return { tables, triggers };
}

function compare(have, want) {
  const out = [];
  for (const [name, w] of Object.entries(want.tables)) {
    const h = have.tables[name];
    if (!h) { out.push(`table ${name}: missing`); continue; }
    for (const part of ["columns", "indexes", "fks"]) {
      const label = { columns: "column", indexes: "index", fks: "foreign key" }[part];
      for (const [k, v] of Object.entries(w[part])) {
        if (!(k in h[part])) out.push(`table ${name}: ${label} ${k} missing (want ${v})`);
        else if (h[part][k] !== v) out.push(`table ${name}: ${label} ${k} is ${h[part][k]}, want ${v}`);
      }
      for (const k of Object.keys(h[part])) if (!(k in w[part])) out.push(`table ${name}: ${label} ${k} should not exist`);
    }
  }
  for (const name of Object.keys(have.tables)) {
    if (!(name in want.tables) && !name.startsWith("_desktop_")) out.push(`table ${name}: no longer in the schema (drop it, or rename it _desktop_* if it is desktop-only)`);
  }
  for (const [name, sql] of Object.entries(want.triggers)) {
    if (!(name in have.triggers)) out.push(`trigger ${name}: missing`);
    else if (have.triggers[name] !== sql) out.push(`trigger ${name}: differs`);
  }
  for (const name of Object.keys(have.triggers)) if (!(name in want.triggers)) out.push(`trigger ${name}: should not exist`);
  return out;
}

const installed = build(":memory:", installedSteps());
const wanted = build(":memory:", [["generated baseline", target]]);
const wantDesc = describe(wanted);
const diffs = compare(describe(installed), wantDesc);
installed.close();

if (!diffs.length) {
  if (writeName) console.log("[check:migrations] nothing to write: installed databases already match the schema");
  console.log(`[check:migrations] ok: 000-baseline + ${migrations.length} migration(s) match prisma/schema.prisma`);
  wanted.close();
  process.exit(0);
}

// Work out the SQL that closes the gap: Prisma diffs a database built like an install against the
// current SQLite schema. Desktop-only tables are removed first so Prisma does not propose dropping them.
const tmpDb = path.join(gen, "check-installed.db");
const tmpConfig = path.join(gen, "check.config.ts");
fs.rmSync(tmpDb, { force: true });
const forDiff = build(tmpDb, installedSteps());
for (const { name } of forDiff.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '\\_desktop\\_%' ESCAPE '\\'`).all()) {
  forDiff.exec(`DROP TABLE "${name}"`);
}
forDiff.close();
fs.writeFileSync(tmpConfig, `import { defineConfig } from "prisma/config";\nexport default defineConfig({ schema: "schema.prisma", datasource: { url: ${JSON.stringify("file:" + tmpDb)} } });\n`);
const r = spawnSync("npx", ["prisma", "migrate", "diff", "--from-config-datasource", "--to-schema", "generated/schema.prisma", "--script", "--config", "generated/check.config.ts"],
  { cwd: dataDir, encoding: "utf8", shell: process.platform === "win32", env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: "1" } });
fs.rmSync(tmpDb, { force: true }); fs.rmSync(tmpConfig, { force: true });

let suggestion = "";
if (r.status === 0) {
  // Same JSON-default quoting as fix-baseline.mjs; Prisma's SQLite output leaves them bare.
  suggestion = r.stdout.replace(/DEFAULT ((?:\{.*\}|\[.*\]))(,?)$/gm, (_m, v, c) => `DEFAULT '${v.replaceAll("'", "''")}'${c}`);
  // Prisma rebuilds a table to change a column, which drops its triggers, and it does not know the
  // post-baseline triggers at all: re-create every wanted trigger (CREATE ... IF NOT EXISTS is a no-op when present).
  const triggerSql = wanted.prepare(`SELECT sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name`).all().map((t) => t.sql.replace(/^CREATE TRIGGER (?!IF NOT EXISTS)/i, "CREATE TRIGGER IF NOT EXISTS ") + ";");
  if (triggerSql.length) suggestion += `\n-- Re-create the autoincrement triggers (no-op when present)\n${triggerSql.join("\n")}\n`;
}
wanted.close();

// Check the suggestion really closes the gap before offering it.
let remaining = diffs;
if (suggestion) {
  const trial = build(":memory:", [...installedSteps(), ["suggested migration", suggestion]]);
  remaining = compare(describe(trial), wantDesc);
  trial.close();
}

if (writeName) {
  if (!suggestion) fail(`prisma migrate diff failed, nothing written:\n${r.stderr || r.stdout}`);
  if (remaining.length) fail(`the generated SQL does not fully match the schema; write the migration by hand. Still different:\n  ${remaining.join("\n  ")}`);
  const nums = migrations.map((m) => Number.parseInt(m.id, 10)).filter(Number.isFinite);
  const id = `${String(Math.max(1, ...nums) + 1).padStart(3, "0")}-${writeName}`;
  const ident = `M${id.replaceAll("-", "_")}`;
  const file = at("schema-migrations", `${id}.ts`);
  const body = suggestion.includes("`") || suggestion.includes("${") ? JSON.stringify(suggestion) : `String.raw\`\n${suggestion.trim()}\n\``;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `// Generated by \`npm run desktop:migration:new -- ${writeName}\` on ${new Date().toISOString().slice(0, 10)}. Review before shipping;\n// once shipped, never edit it (installed databases record the id and will not run it again).\nimport type { DesktopMigration } from "../open-database";\n\nexport const ${ident}: DesktopMigration = {\n  id: "${id}",\n  sql: ${body},\n};\n`);
  const reg = at("migrations.ts");
  let src = read(reg);
  const marker = "// schema-migrations imports (added by desktop:migration:new)\n";
  if (!src.includes(marker) || !/\n\];\s*$/.test(src)) fail(`wrote ${path.relative(dataDir, file)} but could not register it: add ${ident} to DESKTOP_MIGRATIONS in data/migrations.ts by hand`);
  src = src.replace(marker, `${marker}import { ${ident} } from "./schema-migrations/${id}";\n`).replace(/\n\];\s*$/, `\n  ${ident},\n];\n`);
  fs.writeFileSync(reg, src);
  console.log(`[check:migrations] wrote data/schema-migrations/${id}.ts and registered it in data/migrations.ts. Review the SQL, then rebuild.`);
  process.exit(0);
}

const shown = diffs.slice(0, 40);
console.error(`[check:migrations] FAILED: prisma/schema.prisma changed, but installed databases (000-baseline + ${migrations.length} migration(s)) would not get the change:\n  ${shown.join("\n  ")}${diffs.length > shown.length ? `\n  ... and ${diffs.length - shown.length} more` : ""}`);
if (suggestion && !remaining.length) {
  console.error(`\nThis SQL brings them up to date:\n\n${suggestion.trim()}\n\nTo add it as a migration: npm run desktop:migration:new -- <short-name>   (then review the file it writes)`);
} else if (suggestion) {
  console.error(`\nPrisma's suggested SQL leaves these differences, so the migration has to be written by hand:\n  ${remaining.join("\n  ")}\n\nPrisma's suggestion, as a starting point:\n\n${suggestion.trim()}`);
} else {
  console.error(`\nprisma migrate diff failed, so no SQL could be suggested:\n${r.stderr || r.stdout}`);
}
process.exit(1);
