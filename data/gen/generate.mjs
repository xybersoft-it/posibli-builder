// Desktop data layer (sub-project A): regenerate everything derived from prisma/schema.prisma.
//   node data/gen/generate.mjs
// Outputs (git-ignored) in data/generated/: schema.prisma (SQLite), baseline.sql,
// post-baseline.sql, meta.json, client/ (the SQLite Prisma client the bundler aliases @prisma/client to).
// The cloud's Postgres client and prisma/migrations are untouched.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const gen = path.join(dataDir, "generated");
fs.rmSync(gen, { recursive: true, force: true });
fs.mkdirSync(gen, { recursive: true });

const run = (label, cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: dataDir, encoding: "utf8", shell: process.platform === "win32", ...opts });
  if (r.status !== 0) { console.error(`[generate] ${label} failed\n${r.stdout ?? ""}\n${r.stderr ?? ""}`); process.exit(1); }
  console.log(`[generate] ${label} ok`);
  return r.stdout;
};

run("sqlite schema", "node", ["gen/make-sqlite-schema.mjs", "native", "generated/schema.prisma"]);
const sql = run("baseline.sql", "npx", ["prisma", "migrate", "diff", "--from-empty", "--to-schema", "generated/schema.prisma", "--script", "--config", "prisma.config.ts"]);
fs.writeFileSync(path.join(gen, "baseline.sql"), sql);
run("quote json defaults", "node", ["gen/fix-baseline.mjs", "generated/baseline.sql"]);
run("meta.json", "node", ["gen/make-meta.mjs"]);
run("prisma client", "npx", ["prisma", "generate", "--config", "prisma.config.ts"]);
