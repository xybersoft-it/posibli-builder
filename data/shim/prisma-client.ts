// Desktop data layer (sub-project A).
// @ts-nocheck
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import * as gen from "../generated/client/index.js";
import { makeMoneyExtension } from "./money-ext.mjs";

import meta from "../generated/meta.json";
export const Prisma = gen.Prisma;

/** Postgres SQL -> SQLite for the constructs P4 classified as "rewrite". */
export function rewriteSql(sql: string): string {
  return sql
    .replace(/\s+FOR\s+UPDATE\b/gi, "")
    .replace(/(?<![.\w])NOW\(\)/gi, "strftime('%Y-%m-%dT%H:%M:%f+00:00','now')")
    .replace(/SELECT\s+pg_notify\([^)]*\)/gi, "SELECT 1")
    .replace(/SELECT\s+pg_advisory_xact_lock\([^;]*\)\)/gi, "SELECT 1")
    .replace(/\$(\d+)/g, "?$1");
}
const Decimal = Prisma.Decimal;
function wrapRows(rows: any) {
  if (!Array.isArray(rows)) return rows;
  return rows.map((r) => { if (!r || typeof r !== "object") return r; const o = { ...r }; for (const [k, v] of Object.entries(o)) { if (typeof v === "number" && meta.columns[k] !== undefined) o[k] = new Decimal(v).toDecimalPlaces(meta.columns[k], Decimal.ROUND_HALF_UP); else if (typeof v === "bigint" && /^(count|n|total|cnt|seq)$/i.test(k)) o[k] = v; } return o; });
}
function rewriteTemplate(first: any, rest: any[]): [any, any[]] {
  if (first && Array.isArray(first.strings) && !Array.isArray(first)) { // Prisma.Sql
    return [new Prisma.Sql(first.strings.map(rewriteSql), first.values), rest];
  }
  if (Array.isArray(first)) { const s: any = first.map(rewriteSql); s.raw = s; return [s, rest]; }
  return [first, rest];
}

const lowerFirst = (m: string) => m[0].toLowerCase() + m.slice(1);
const modelOfDelegate: Record<string, string> = Object.fromEntries(Object.keys((meta as any).uniques ?? {}).map((m) => [lowerFirst(m), m]));
/** createMany/createManyAndReturn with skipDuplicates (Postgres ON CONFLICT DO NOTHING), which SQLite's Prisma lacks. */
function wrapDelegate(delegate: any, model: string) {
  return new Proxy(delegate, {
    get(t, prop) {
      const v = Reflect.get(t, prop, t);
      if ((prop === "createMany" || prop === "createManyAndReturn") && typeof v === "function") {
        return async (args: any) => {
          if (!args?.skipDuplicates) return v.call(t, args);
          const { skipDuplicates, data, ...rest } = args; const rows: any[] = Array.isArray(data) ? data : [data];
          const keep = await withoutExisting(t, model, rows);
          if (!keep.length) return prop === "createMany" ? { count: 0 } : [];
          return v.call(t, { ...rest, data: keep });
        };
      }
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
}
function wrapClient(c: any): any {
  return new Proxy(c, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, target);
      if (prop === "$queryRaw") return async (first: any, ...rest: any[]) => { const [f, r] = rewriteTemplate(first, rest); return wrapRows(await target.$queryRaw(f, ...r)); };
      if (prop === "$executeRaw") return (first: any, ...rest: any[]) => { const [f, r] = rewriteTemplate(first, rest); return target.$executeRaw(f, ...r); };
      if (prop === "$queryRawUnsafe") return async (sql: string, ...p: any[]) => wrapRows(await target.$queryRawUnsafe(rewriteSql(sql), ...p));
      if (prop === "$executeRawUnsafe") return (sql: string, ...p: any[]) => { const plan = truncatePlan(sql); return plan ? runTruncate(target, plan) : target.$executeRawUnsafe(rewriteSql(sql), ...p); };
      if (prop === "$transaction") return (arg: any, opts?: any) => typeof arg === "function" ? target.$transaction((tx: any) => arg(wrapClient(tx)), stripIsolation(opts)) : target.$transaction(arg, stripIsolation(opts));
      if (typeof prop === "string" && modelOfDelegate[prop] && v && typeof v === "object") return wrapDelegate(v, modelOfDelegate[prop]);
      if (typeof v === "function") return v.bind(target);
      return v;
    },
  });
}
const stripIsolation = (o: any) => { if (!o) return o; const { isolationLevel, ...rest } = o; return rest; };

// ---- Postgres-only Prisma arguments -> SQLite equivalents ----
/** `mode: "insensitive"` is unsupported on SQLite; LIKE is already ASCII-case-insensitive there. */
function stripMode(v: any): any {
  if (Array.isArray(v)) return v.map(stripMode);
  if (!v || typeof v !== "object" || v instanceof Date || Prisma.Decimal.isDecimal(v)) return v;
  const o: any = {};
  for (const [k, x] of Object.entries(v)) { if (k === "mode" && (x === "insensitive" || x === "default")) continue; o[k] = stripMode(x); }
  return o;
}

/** Rows of a createMany that would not violate any unique key of `model`. */
async function withoutExisting(delegate: any, model: string, rows: any[]) {
  const sets: string[][] = (meta as any).uniques?.[model] ?? [];
  const keyOf = (r: any, fields: string[]) => { const v = fields.map((f) => r[f]); return v.some((x) => x === undefined || x === null) ? null : JSON.stringify(v.map((x) => (x instanceof Date ? x.toISOString() : Prisma.Decimal.isDecimal(x) ? x.toString() : x))); };
  const seen = sets.map(() => new Set<string>());
  // existing rows, per unique set, in chunks (SQLite caps bound variables)
  for (let si = 0; si < sets.length; si++) {
    const fields = sets[si]; const tuples = rows.filter((r) => keyOf(r, fields) !== null);
    for (let i = 0; i < tuples.length; i += 100) {
      const chunk = tuples.slice(i, i + 100);
      const where = fields.length === 1 ? { [fields[0]]: { in: chunk.map((r) => r[fields[0]]) } } : { OR: chunk.map((r) => Object.fromEntries(fields.map((f) => [f, r[f]]))) };
      const found = await delegate.findMany({ where, select: Object.fromEntries(fields.map((f) => [f, true])) });
      for (const f of found) seen[si].add(keyOf(f, fields)!);
    }
  }
  const out: any[] = [];
  for (const r of rows) {
    const keys = sets.map((f) => keyOf(r, f));
    if (keys.some((k, i) => k !== null && seen[i].has(k))) continue;
    keys.forEach((k, i) => { if (k !== null) seen[i].add(k); });
    out.push(r);
  }
  return out;
}
const isUniqueViolation = (e: any) => e?.code === "P2002" || /UNIQUE constraint failed/i.test(String(e?.message));
const dialectExtension = Prisma.defineExtension({
  name: "sqlite-dialect",
  query: { $allModels: { async $allOperations({ model, operation, args, query }: any) {
    let a = args;
    if (process.env.SHIM_TRACE === "2") console.error(`[shim] prisma> ${model}.${operation} ${JSON.stringify(args, (_k, v) => typeof v === "bigint" ? String(v) : v)?.slice(0, 300)}`);
    if (a && (a.where || a.having)) a = { ...a, where: a.where && stripMode(a.where), having: a.having && stripMode(a.having) };
    if (!process.env.SHIM_TRACE) return query(a);
    const t = Date.now(); try { return await query(a); } finally { const ms = Date.now() - t; if (ms > 300) console.error(`[shim] slow prisma ${operation} ${ms}ms`); }
  } } },
});

// ---- TRUNCATE ... [CASCADE]: SQLite has none; DELETE the tables (and, for CASCADE, every table that references them) ----
const fkEdges: Record<string, string[]> = meta.fkEdges ?? {}; // referenced table -> tables that reference it
function truncatePlan(sql: string): string[] | null {
  const m = /^\s*TRUNCATE\s+(?:TABLE\s+)?([\s\S]*?)(?:\s+RESTART\s+IDENTITY)?(\s+CASCADE)?\s*;?\s*$/i.exec(sql);
  if (!m) return null;
  const tables = m[1].split(",").map((t) => t.trim().replace(/^"|"$/g, "").replace(/^public\./, "")).filter(Boolean);
  const all = new Set(tables);
  if (m[2]) { const stack = [...tables]; while (stack.length) for (const d of fkEdges[stack.pop()!] ?? []) if (!all.has(d)) { all.add(d); stack.push(d); } }
  return [...all];
}
async function runTruncate(target: any, tables: string[]) {
  await target.$executeRawUnsafe("PRAGMA foreign_keys=OFF");
  try { for (const t of tables) await target.$executeRawUnsafe(`DELETE FROM "${t}"`); }
  finally { await target.$executeRawUnsafe("PRAGMA foreign_keys=ON"); }
  return 0;
}

export class PrismaClient {
  constructor(_opts?: any) {
    const url = process.env.SHIM_SQL_DB;
    if (!url) throw new Error("shim: SHIM_SQL_DB is not set (the vitest slice config sets it)");
    const base = new gen.PrismaClient({ adapter: new PrismaBetterSqlite3({ url: "file:" + url }) });
    if (process.env.SHIM_SYNCHRONOUS) void base.$queryRawUnsafe(`PRAGMA synchronous=${process.env.SHIM_SYNCHRONOUS}`).catch(() => {}); // tests only; the app keeps FULL
    return wrapClient(base.$extends(dialectExtension).$extends(makeMoneyExtension(Prisma, meta)));
  }
}
export default { PrismaClient, Prisma };
