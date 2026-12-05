// Desktop data layer (sub-project A).
import fs from "node:fs";
export function parseSchema(file = "generated/schema.prisma") {
  const src = fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const models = {}; let cur = null;
  const scalarTypes = new Set(["String", "Int", "BigInt", "Float", "Decimal", "Boolean", "DateTime", "Json", "Bytes"]);
  for (const raw of src.split("\n")) {
    const line = raw.replace(/\/\/.*$/, "").trim();
    let m = line.match(/^model (\w+) \{/); if (m) { cur = { name: m[1], fields: [], table: null, compoundId: null, compoundUniques: [] }; models[m[1]] = cur; continue; }
    if (line === "}") { cur = null; continue; }
    if (!cur || !line) continue;
    if (line.startsWith("@@")) {
      const mp = line.match(/^@@map\("([^"]+)"\)/); if (mp) cur.table = mp[1];
      const id = line.match(/^@@id\(\[([^\]]+)\]/); if (id) cur.compoundId = id[1].split(",").map((x) => x.trim());
      const uq = line.match(/^@@unique\(\[([^\]]+)\]/); if (uq) cur.compoundUniques.push(uq[1].split(",").map((x) => x.trim().replace(/\(.*$/, "")));
      continue;
    }
    const f = line.match(/^(\w+)\s+(\w+)(\[\])?(\?)?(.*)$/); if (!f) continue;
    const [, name, type, list, opt, rest] = f;
    const rel = rest.match(/@relation\(([^)]*)\)/);
    const from = rel && rel[1].match(/fields:\s*\[([^\]]+)\]/); const to = rel && rel[1].match(/references:\s*\[([^\]]+)\]/);
    cur.fields.push({
      name, type, isList: !!list, isRequired: !opt && !list, kind: scalarTypes.has(type) ? "scalar" : "object",
      hasDefault: /@default\(/.test(rest) || /@updatedAt/.test(rest), isId: /@id\b/.test(rest), isUnique: /@unique\b/.test(rest),
      decimal: (() => { const d = rest.match(/@db\.Decimal\((\d+),\s*(\d+)\)/); return d ? { p: +d[1], s: +d[2] } : null; })(),
      defaultText: (rest.match(/@default\(([^)]*\)?)\)/) ?? [])[1], map: (rest.match(/@map\("([^"]+)"\)/) ?? [])[1],
      from: from ? from[1].split(",").map((x) => x.trim()) : null, to: to ? to[1].split(",").map((x) => x.trim()) : null,
    });
  }
  return models;
}
