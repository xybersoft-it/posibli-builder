// Desktop data layer (sub-project A).
import fs from "node:fs";
import { parseSchema } from "./parse-schema.mjs";
const models = parseSchema("../../posibli-integration/prisma/schema.prisma");
const scales = {}, relations = {}, columns = {}, uniques = {};
for (const m of Object.values(models)) {
  // every unique key set of the model (primary key, single-field @unique, @@id, @@unique), by Prisma field name
  const sets = [];
  if (m.compoundId) sets.push(m.compoundId);
  for (const f of m.fields) { if (f.kind === "scalar" && (f.isId || f.isUnique)) sets.push([f.name]); }
  for (const c of m.compoundUniques) sets.push(c);
  if (sets.length) uniques[m.name] = sets;
  for (const f of m.fields) {
    if (f.kind === "scalar" && f.decimal) { (scales[m.name] ??= {})[f.name] = f.decimal.s; const col = f.map ?? f.name; columns[col] = Math.max(columns[col] ?? 0, f.decimal.s); }
    else if (f.kind === "object" && models[f.type]) (relations[m.name] ??= {})[f.name] = f.type;
  }
}
// foreign-key graph (referenced table -> tables referencing it) for TRUNCATE ... CASCADE emulation
const fkEdges = {};
{
  const sql = fs.readFileSync("generated/baseline.sql", "utf8");
  for (const m of sql.matchAll(/CREATE TABLE "(\w+)" \(([\s\S]*?)\n\);/g)) for (const r of m[2].matchAll(/REFERENCES "(\w+)"/g)) (fkEdges[r[1]] ??= []).push(m[1]);
}
fs.writeFileSync("generated/meta.json", JSON.stringify({ scales, relations, columns, fkEdges, uniques }));
console.log("models with decimals:", Object.keys(scales).length, "decimal fields:", Object.values(scales).reduce((n, o) => n + Object.keys(o).length, 0), "columns:", Object.keys(columns).length);
