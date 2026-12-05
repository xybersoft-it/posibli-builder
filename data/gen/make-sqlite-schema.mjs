// Desktop data layer (sub-project A).
// usage: node gen/make-sqlite-schema.mjs <money: native|scaled> [outFile]
import fs from "node:fs";
const money = process.argv[2] ?? "native";
const outFile = process.argv[3] ?? "generated/schema.prisma";
let s = fs.readFileSync("../../posibli-integration/prisma/schema.prisma", "utf8").replaceAll("\r\n", "\n");
const stats = { lists: 0, decimals: 0, dbDate: 0, scaledFields: [] };

// generator + datasource
s = s.replace(/generator client \{[^}]*\}/, `generator client {\n  provider = "prisma-client-js"\n  output   = "./client"\n}`);
s = s.replace(/datasource db \{[^}]*\}/, `datasource db {\n  provider = "sqlite"\n}`);

// @db.Date -> plain DateTime
s = s.replace(/\s*@db\.Date\b/g, () => { stats.dbDate++; return ""; });

// scalar lists -> Json (empty array default)
s = s.replace(/^(\s+\w+\s+)(String|Int|Float|Decimal|Boolean|DateTime|BigInt)\[\]((?:\s+@\w+(?:\([^)\n]*\))*)*)/gm, (m, head, _t, attrs) => {
  stats.lists++;
  const clean = attrs.replace(/\s*@default\(\[\]\)/, "");
  return `${head}Json${clean} @default("[]")`;
});

// money
let model = "";
s = s.split("\n").map((line) => {
  const mm = line.match(/^model (\w+)/); if (mm) model = mm[1];
  const d = line.match(/^(\s+)(\w+)(\s+)Decimal(\??)(.*?)@db\.Decimal\((\d+),\s*(\d+)\)(.*)$/);
  if (!d) return line;
  stats.decimals++;
  const [, ind, name, sp, opt, mid, , scale, rest] = d;
  if (money === "native") return `${ind}${name}${sp}Decimal${opt}${mid}${rest}`.replace(/\s+$/, "");
  stats.scaledFields.push({ model, name, scale: Number(scale) });
  // scaled: BigInt holding value * 10^scale; numeric defaults are rewritten
  const fixedRest = rest.replace(/@default\(([-\d.]+)\)/, (_x, v) => `@default(${Math.round(Number(v) * 10 ** Number(scale))})`);
  const fixedMid = mid.replace(/@default\(([-\d.]+)\)/, (_x, v) => `@default(${Math.round(Number(v) * 10 ** Number(scale))})`);
  return `${ind}${name}${sp}BigInt${opt}${fixedMid}${fixedRest}`.replace(/\s+$/, "");
}).join("\n");

// non-id autoincrement (SQLite only autoincrements an INTEGER PRIMARY KEY): default to 0 and
// emit a trigger that sets the column to the row's rowid, which is monotonic per table.
const triggers = [];
{
  let cur = null, curTable = null; const lines = s.split("\n");
  // first pass: find table names
  const tableOf = {}; let m0 = null;
  for (const l of lines) { const a = l.match(/^model (\w+)/); if (a) m0 = a[1]; const b = l.match(/@@map\("([^"]+)"\)/); if (b && m0) tableOf[m0] = b[1]; }
  s = lines.map((l) => {
    const a = l.match(/^model (\w+)/); if (a) { cur = a[1]; curTable = tableOf[cur] ?? cur; }
    const f = l.match(/^\s+(\w+)\s+BigInt\b.*@default\(autoincrement\(\)\)/);
    if (!f) return l;
    const col = (l.match(/@map\("([^"]+)"\)/) ?? [])[1] ?? f[1];
    triggers.push({ model: cur, table: curTable, column: col });
    return l.replace("@default(autoincrement())", "@default(0)");
  }).join("\n");
}
stats.autoincrementTriggers = triggers;
fs.writeFileSync("generated/post-baseline.sql", triggers.map((t) =>
  `CREATE TRIGGER IF NOT EXISTS ${t.table}_${t.column}_seq AFTER INSERT ON "${t.table}" WHEN NEW."${t.column}" = 0 BEGIN UPDATE "${t.table}" SET "${t.column}" = NEW.rowid WHERE rowid = NEW.rowid; END;`).join("\n") + "\n");

fs.mkdirSync("generated", { recursive: true });
fs.writeFileSync(outFile, s);
fs.writeFileSync(outFile.replace(/\.prisma$/, ".stats.json"), JSON.stringify(stats, null, 1));
console.log(JSON.stringify({ money, ...stats, scaledFields: stats.scaledFields.length }));
