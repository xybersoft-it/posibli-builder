// Desktop data layer (sub-project A).
// which SQLite rejects. Quote them.
import fs from "node:fs";
const f = process.argv[2] ?? "generated/baseline.sql";
let sql = fs.readFileSync(f, "utf8"); let n = 0;
sql = sql.replace(/DEFAULT ((?:\{.*\}|\[.*\]))(,?)$/gm, (_m, v, c) => { n++; return `DEFAULT '${v.replaceAll("'", "''")}'${c}`; });
fs.writeFileSync(f, sql); console.log("quoted json defaults:", n);
