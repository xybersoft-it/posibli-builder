// Desktop data layer (sub-project A).
// Covers the surface measured by probes/p3-inventory.mjs; everything else throws "not supported".
import Database from "better-sqlite3";
import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import { matches, getPath, cmp, norm, deepEqual, evalExpr, isPlain, clone } from "./query";
import { applyUpdate, hasOperators } from "./update";
import { aggregate as runAggregate } from "./aggregate";

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ ObjectId â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
let oidCounter = crypto.randomBytes(3).readUIntBE(0, 3);
const oidRandom = crypto.randomBytes(5).toString("hex");
export class ObjectId {
  hex: string;
  constructor(v?: any) {
    if (v instanceof ObjectId) this.hex = v.hex;
    else if (typeof v === "string") { if (!/^[0-9a-fA-F]{24}$/.test(v)) throw new Error(`input must be a 24 character hex string, got "${v}"`); this.hex = v.toLowerCase(); }
    else { oidCounter = (oidCounter + 1) & 0xffffff; this.hex = Math.floor(Date.now() / 1000).toString(16).padStart(8, "0") + oidRandom + oidCounter.toString(16).padStart(6, "0"); }
  }
  static createFromTime(sec: number) { const o = new ObjectId(); o.hex = Math.floor(sec).toString(16).padStart(8, "0") + "0".repeat(16); return o; }
  static isValid(v: any) { return v instanceof ObjectId || (typeof v === "string" && /^[0-9a-fA-F]{24}$/.test(v)); }
  toString() { return this.hex; }
  toHexString() { return this.hex; }
  toJSON() { return this.hex; }
  equals(o: any) { return String(o) === this.hex; }
  getTimestamp() { return new Date(parseInt(this.hex.slice(0, 8), 16) * 1000); }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Schema â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export type Spec = {
  kind: "string" | "number" | "boolean" | "date" | "mixed" | "array" | "object" | "map" | "objectid";
  of?: Spec; children?: Record<string, Spec>; noId?: boolean;
  default?: any; hasDefault?: boolean; required?: boolean; enum?: any[]; lowercase?: boolean; trim?: boolean; select?: boolean; immutable?: boolean;
};
const CTORS: Array<[any, Spec["kind"]]> = [[String, "string"], [Number, "number"], [Boolean, "boolean"], [Date, "date"], [Object, "mixed"], [Map, "map"]];
const isTypeSpec = (d: any) => d && typeof d === "object" && !Array.isArray(d) && "type" in d && !(isPlain(d.type) && !(d.type instanceof Schema) && Object.keys(d.type).length > 0 && ("type" in d.type));

function parseField(d: any): Spec {
  if (typeof d === "function" || d === Mixed || d === ObjectIdType) return kindOf(d);
  if (Array.isArray(d)) {
    const inner = d[0];
    if (inner === undefined) return { kind: "array", of: { kind: "mixed" } };
    if (isPlain(inner) && !isTypeSpec(inner)) return { kind: "array", of: parseObject(inner, true) };
    return { kind: "array", of: parseField(inner) };
  }
  if (d instanceof Schema) return { kind: "object", children: d.tree, noId: d.noId };
  if (isTypeSpec(d)) {
    const base = parseField(d.type);
    const s: Spec = { ...base };
    if ("default" in d) { s.default = d.default; s.hasDefault = true; }
    if (d.required) s.required = !!d.required;
    if (d.enum) s.enum = Array.isArray(d.enum) ? d.enum : d.enum.values;
    if (d.lowercase) s.lowercase = true; if (d.trim) s.trim = true; if (d.immutable) s.immutable = true;
    if (d.select === false) s.select = false;
    if (d.type === Map && d.of) s.of = parseField(d.of);
    return s;
  }
  if (isPlain(d)) return parseObject(d, false);
  throw new Error("shim: unsupported schema definition " + String(d));
}
function kindOf(t: any): Spec {
  if (t === Mixed || t === Object) return { kind: "mixed" };
  if (t === ObjectIdType) return { kind: "objectid" };
  for (const [c, k] of CTORS) if (t === c) return { kind: k };
  throw new Error("shim: unsupported schema type " + (t?.name ?? String(t)));
}
function parseObject(def: any, sub: boolean): Spec {
  const children: Record<string, Spec> = {}; let noId = false;
  for (const [k, v] of Object.entries(def)) { if (k === "_id" && v === false) { noId = true; continue; } children[k] = parseField(v); }
  return { kind: "object", children, noId };
}

export const Mixed = Symbol("Mixed") as any;
export const ObjectIdType = ObjectId as any;
export class Schema {
  tree: Record<string, Spec> = {}; noId = false; opts: any; indexes: Array<{ fields: Record<string, 1 | -1>; opts: any }> = []; hooks: Record<string, Function[]> = {}; sets: Record<string, any> = {};
  static Types = { Mixed, ObjectId: ObjectIdType };
  constructor(def: any, opts: any = {}) { this.opts = opts; const o = parseObject(def, false); this.tree = o.children!; this.noId = !!o.noId;
    for (const [k, s] of Object.entries(this.tree)) if (s.kind !== "object" && (def[k] as any)?.unique !== undefined || (def[k] as any)?.index || (def[k] as any)?.sparse) { const d = def[k] as any; this.indexes.push({ fields: { [k]: 1 }, opts: { unique: !!d.unique, sparse: !!d.sparse } }); } else collectIndexes(def[k], k, this.indexes); }
  index(fields: any, opts: any = {}) { this.indexes.push({ fields, opts }); return this; }
  set(k: string, v: any) { this.sets[k] = v; return this; }
  pre(ev: string, fn: Function) { (this.hooks["pre:" + ev] ??= []).push(fn); return this; }
  post(ev: string, fn: Function) { (this.hooks["post:" + ev] ??= []).push(fn); return this; }
}
// nested-object field-level index declarations (e.g. `a: { b: { type: String, index: true } }`)
function collectIndexes(d: any, path: string, out: any[]) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return;
  if (isTypeSpec(d)) { if (d.unique !== undefined || d.index || d.sparse) out.push({ fields: { [path]: 1 }, opts: { unique: !!d.unique, sparse: !!d.sparse } }); return; }
  for (const [k, v] of Object.entries(d)) collectIndexes(v, path + "." + k, out);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ spec helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function childSpec(spec: Spec | undefined, key: string): Spec | undefined {
  if (!spec) return undefined;
  if (spec.kind === "object") return spec.children?.[key];
  if (spec.kind === "array") return /^\d+$/.test(key) || key === "$" || key === "$[]" || /^\$\[\w+\]$/.test(key) ? spec.of : childSpec(spec.of, key);
  if (spec.kind === "map") return spec.of ?? { kind: "mixed" };
  if (spec.kind === "mixed") return { kind: "mixed" };
  return undefined;
}
export function specAt(schema: Schema, path: string): Spec | undefined {
  let cur: Spec | undefined = { kind: "object", children: schema.tree };
  for (const seg of path.split(".")) { cur = childSpec(cur, seg); if (!cur) return undefined; }
  return cur;
}
export function cast(spec: Spec | undefined, v: any): any {
  if (v === null || v === undefined || !spec) return v;
  switch (spec.kind) {
    case "string": { if (typeof v === "object" && !(v instanceof ObjectId) && !Array.isArray(v) && !(v instanceof Date)) return v; let s = typeof v === "string" ? v : String(v); if (spec.trim) s = s.trim(); if (spec.lowercase) s = s.toLowerCase(); return s; }
    case "number": return typeof v === "number" ? v : (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : typeof v === "boolean" ? Number(v) : v);
    case "boolean": return typeof v === "boolean" ? v : v === "true" || v === 1 || v === "1" ? true : v === "false" || v === 0 || v === "0" ? false : v;
    case "date": return v instanceof Date ? v : (typeof v === "string" || typeof v === "number") && !Number.isNaN(new Date(v).getTime()) ? new Date(v) : v;
    case "objectid": return v instanceof ObjectId ? v : typeof v === "string" && ObjectId.isValid(v) ? new ObjectId(v) : v;
    case "array": return Array.isArray(v) ? v.map((x) => cast(spec.of, x)) : v;
    case "object": return typeof v === "object" && !Array.isArray(v) ? castObject(spec, v, false) : v;
    default: return v;
  }
}
function castObject(spec: Spec, v: any, top: boolean, isInsert = false): any {
  const out: any = {};
  for (const [k, val] of Object.entries(v)) {
    if (k === "_id" || k === "__v") { out[k] = val; continue; }
    const cs = spec.children?.[k];
    if (!cs) continue; // strict mode: unknown paths dropped
    out[k] = cast(cs, val);
  }
  return out;
}

function applyDefaults(spec: Spec, v: any, isTop: boolean, schema: Schema) {
  for (const [k, cs] of Object.entries(spec.children ?? {})) {
    if (v[k] === undefined) {
      if (cs.hasDefault) v[k] = cast(cs, typeof cs.default === "function" ? cs.default() : clone(cs.default));
      else if (cs.kind === "array") v[k] = [];
      else if (cs.kind === "object" && cs.children && Object.values(cs.children).some((c) => c.hasDefault || c.kind === "array")) { v[k] = {}; applyDefaults(cs, v[k], false, schema); if (!Object.keys(v[k]).length) delete v[k]; }
    } else if (v[k] !== null) {
      if (cs.kind === "object" && cs.children && isPlain(v[k])) applyDefaults(cs, v[k], false, schema);
      if (cs.kind === "array" && cs.of?.kind === "object" && Array.isArray(v[k])) for (const el of v[k]) { if (isPlain(el)) { applyDefaults(cs.of, el, false, schema); if (!cs.of.noId && el._id === undefined) el._id = new ObjectId(); } }
    }
  }
}
function validate(spec: Spec, v: any, path: string, errs: Record<string, any>) {
  for (const [k, cs] of Object.entries(spec.children ?? {})) {
    const val = v?.[k]; const p = path ? path + "." + k : k;
    if (cs.required && (val === undefined || val === null || (cs.kind === "string" && val === ""))) errs[p] = { path: p, kind: "required", message: `Path \`${p}\` is required.` };
    if (cs.enum && val !== undefined && val !== null && !cs.enum.includes(val)) errs[p] = { path: p, kind: "enum", message: `\`${val}\` is not a valid enum value for path \`${p}\`.` };
    if (val && cs.kind === "object" && cs.children) validate(cs, val, p, errs);
    if (Array.isArray(val) && cs.kind === "array" && cs.of?.kind === "object") val.forEach((el, i) => validate(cs.of!, el, `${p}.${i}`, errs));
  }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ storage â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
let sqlite: Database.Database | null = null;
export function getDb() {
  if (!sqlite) { sqlite = new Database(process.env.SHIM_DOC_DB ?? ":memory:"); sqlite.pragma("journal_mode = WAL"); sqlite.pragma("synchronous = " + (process.env.SHIM_SYNCHRONOUS ?? "FULL")); sqlite.pragma("busy_timeout = 10000"); if (process.env.SHIM_TRACE) traceSlow(sqlite); }
  return sqlite;
}
/** SHIM_TRACE=1: report statements slower than 200ms (and a per-second statement count) to stderr. */
function traceSlow(db: any) {
  const orig = db.prepare.bind(db); let n = 0; setInterval(() => { if (n) console.error(`[shim] ${n} doc statements/s`); n = 0; }, 1000).unref();
  db.prepare = (sql: string) => { const st = orig(sql); for (const m of ["all", "get", "run"]) { const f = st[m].bind(st); st[m] = (...a: any[]) => { n++; const t = Date.now(); try { return f(...a); } finally { const ms = Date.now() - t; if (ms > 200) console.error(`[shim] slow doc ${m} ${ms}ms: ${sql.slice(0, 200)}`); } }; } return st; };
}
const tableName = (c: string) => "c_" + c.replace(/[^a-zA-Z0-9_]/g, "_");
const jpath = (p: string) => "$." + p;

class DuplicateKey extends Error {
  code = 11000; keyPattern: any; keyValue: any; constructor(coll: string, idx: string, kv: any) { super(`E11000 duplicate key error collection: ${coll} index: ${idx} dup key: ${JSON.stringify(kv)}`); this.name = "MongoServerError"; if (process.env.SHIM_TRACE) console.error("[shim] " + this.message); this.keyValue = kv; this.keyPattern = Object.fromEntries(Object.keys(kv ?? {}).map((k) => [k, 1])); }
}
class ValidationError extends Error { errors: any; constructor(model: string, errors: any) { super(`${model} validation failed: ` + Object.values(errors).map((e: any) => e.message).join(", ")); this.name = "ValidationError"; this.errors = errors; } }

function partialToSql(pfe: any, prefix = "doc"): string {
  const parts: string[] = [];
  for (const [f, c] of Object.entries(pfe ?? {})) {
    const col = `json_extract(${prefix},'${jpath(f)}')`; const ty = `json_type(${prefix},'${jpath(f)}')`;
    const conds = isPlain(c) ? Object.entries(c as any) : [["$eq", c]];
    for (const [op, v] of conds as any[]) {
      if (op === "$exists") parts.push(v ? `${col} IS NOT NULL` : `${col} IS NULL`);
      else if (op === "$type") parts.push(`${ty} IN (${({ number: "'integer','real'", string: "'text'", bool: "'true','false'" } as any)[v] ?? "'text'"})`);
      else if (op === "$eq") parts.push(typeof v === "number" ? `${col} = ${v}` : `${col} = '${String(v).replace(/'/g, "''")}'`);
      else throw new Error("shim: partialFilterExpression operator not supported: " + op);
    }
  }
  return parts.join(" AND ");
}

export class Model {
  static modelName: string; static schema: Schema; static collection: { collectionName: string; name: string };
  static hooks: any;
  isNew = true; __doc: any;
}

function hydrate(schema: Schema, raw: any): any {
  const walk = (spec: Spec | undefined, v: any): any => {
    if (v === null || v === undefined || !spec) return v;
    if (spec.kind === "date") return typeof v === "string" ? new Date(v) : v;
    if (spec.kind === "objectid") return typeof v === "string" ? new ObjectId(v) : v;
    if (spec.kind === "array" && Array.isArray(v)) return v.map((x) => walk(spec.of, x));
    if (spec.kind === "object" && isPlain(v)) { for (const k of Object.keys(v)) { const cs = spec.children?.[k]; if (cs) v[k] = walk(cs, v[k]); } return v; }
    if (spec.kind === "map" && isPlain(v)) return v;
    return v;
  };
  walk({ kind: "object", children: schema.tree }, raw);
  if (raw._id && typeof raw._id === "string" && ObjectId.isValid(raw._id) && !schema.tree._id) raw._id = new ObjectId(raw._id);
  return raw;
}
function serialize(doc: any): string {
  return JSON.stringify(doc, (_k, v) => v);
}

export function model<T = any>(name: string, schema: Schema, collectionName?: string): any {
  const coll = collectionName ?? (name.toLowerCase() + "s");
  const table = tableName(coll);
  const db = getDb();
  db.exec(`CREATE TABLE IF NOT EXISTS ${table} (_id TEXT PRIMARY KEY, doc TEXT NOT NULL)`);
  let idxSeq = 0; const idxNames: string[] = [];
  const buildIndexes = () => {
    for (const ix of schema.indexes) {
      const cols = Object.keys(ix.fields);
      const name = ix.opts?.name ?? cols.join("_") + "_" + (ix.fields[cols[0]] ?? 1);
      const sqlName = `ix_${table}_${(++idxSeq)}`;
      const expr = cols.map((c) => `json_extract(doc,'${jpath(c)}')`);
      const keyExpr = ix.opts?.unique ? expr.map((e) => `IFNULL(${e}, '\u0001null')`) : expr;
      const where = [ix.opts?.sparse ? cols.map((c) => `json_extract(doc,'${jpath(c)}') IS NOT NULL`).join(" AND ") : "", ix.opts?.partialFilterExpression ? partialToSql(ix.opts.partialFilterExpression) : ""].filter(Boolean).join(" AND ");
      try { db.exec(`CREATE ${ix.opts?.unique ? "UNIQUE " : ""}INDEX IF NOT EXISTS ${sqlName} ON ${table} (${keyExpr.join(",")})${where ? " WHERE " + where : ""}`); idxNames.push(name); (M.__idx ??= {})[sqlName] = name; } catch (e: any) { throw new Error(`shim: cannot build index ${name} on ${coll}: ${e.message}`); }
    }
  };

  const wrapErr = (e: any, kv?: any) => { if (e?.code === "SQLITE_CONSTRAINT_UNIQUE" || /UNIQUE constraint failed/.test(e?.message ?? "")) { const m = /index '([^']+)'/.exec(e.message ?? ""); const name = m ? (M.__idx?.[m[1]] ?? m[1]) : "unique"; throw new DuplicateKey(coll, name, kv ?? {}); } if (e?.code === "SQLITE_CONSTRAINT_PRIMARYKEY") throw new DuplicateKey(coll, "_id_", kv ?? {}); throw e; };

  const toDocument = (raw: any, isNew = false) => {
    const d = new (M as any)(); Object.assign(d, raw); Object.defineProperty(d, "isNew", { value: isNew, writable: true, enumerable: false }); return d;
  };

  function prepareNew(data: any) {
    const spec: Spec = { kind: "object", children: schema.tree };
    const v = castObject(spec, data, true);
    if (data._id !== undefined) v._id = typeof data._id === "string" ? data._id : data._id; else if (!schema.tree._id) v._id = new ObjectId();
    applyDefaults(spec, v, true, schema);
    if (v.__v === undefined && !(schema.opts?.versionKey === false)) v.__v = 0;
    // subdocument _ids for arrays-of-objects present in input (defaults handle the rest)
    for (const [k, cs] of Object.entries(schema.tree)) if (cs.kind === "array" && cs.of?.kind === "object" && Array.isArray(v[k])) for (const el of v[k]) if (isPlain(el) && !cs.of.noId && el._id === undefined) el._id = new ObjectId();
    const errs: Record<string, any> = {}; validate(spec, v, "", errs);
    if (Object.keys(errs).length) throw new ValidationError(name, errs);
    return v;
  }
  const normId = (id: any) => typeof id === "string" ? id : id instanceof ObjectId ? id.hex : String(id);
  const stored = (v: any) => JSON.parse(serialize(v)); // dates -> ISO strings, ObjectIds -> hex

  // ---------- reading ----------
  const selectRows = (filter: any, opts: { sort?: any; limit?: number; skip?: number } = {}) => {
    const { sql, params } = pushdown(schema, filter);
    const rows = db.prepare(`SELECT doc FROM ${table}${sql ? " WHERE " + sql : ""}`).all(...params) as any[];
    let docs = rows.map((r) => JSON.parse(r.doc));
    docs = docs.map((d) => hydrate(schema, d));
    docs = docs.filter((d) => matches(d, filter));
    if (opts.sort) docs = sortDocs(docs, opts.sort);
    if (opts.skip) docs = docs.slice(opts.skip);
    if (opts.limit) docs = docs.slice(0, opts.limit);
    return docs;
  };
  const sortDocs = (docs: any[], sort: any) => {
    const keys = typeof sort === "string" ? sort.split(/\s+/).filter(Boolean).map((s) => s.startsWith("-") ? [s.slice(1), -1] : [s, 1]) : Object.entries(sort).map(([k, v]: any) => [k, v === "desc" || v === -1 ? -1 : 1]);
    return docs.map((d, i) => [d, i] as const).sort((a, b) => { for (const [k, dir] of keys as any) { const c = cmp(getPath(a[0], k as string)[0], getPath(b[0], k as string)[0]); if (c) return c * (dir as number); } return a[1] - b[1]; }).map((x) => x[0]);
  };
  const project = (docs: any[], proj: any, strip: boolean) => {
    const sel = proj ? (typeof proj === "string" ? Object.fromEntries(proj.split(/\s+/).filter(Boolean).map((s) => s.startsWith("-") ? [s.slice(1), 0] : s.startsWith("+") ? [s.slice(1), 1] : [s, 1])) : proj) : {};
    const inc = Object.entries(sel).filter(([, v]) => v && v !== 0).map(([k]) => k).filter((k) => k !== "_id" || false);
    const exc = Object.entries(sel).filter(([, v]) => v === 0 || v === false).map(([k]) => k);
    const hiddenPaths = Object.entries(schema.tree).filter(([, s]) => s.select === false).map(([k]) => k);
    const plusSelected = Object.entries(sel).filter(([, v]) => v === 1 && hiddenPaths.includes("")).length;
    return docs.map((d) => {
      let o: any = d;
      if (inc.length) { o = {}; for (const k of inc) { const v = getPath(d, k); if (v.length) setPath(o, k, clone(v[0])); } if (d._id !== undefined && sel._id !== 0) o._id = d._id; }
      else { o = { ...d }; }
      for (const k of exc) delete o[k];
      const explicitInc = new Set(Object.entries(sel).filter(([, v]) => v === 1 || v === true).map(([k]) => k));
      for (const h of hiddenPaths) if (!explicitInc.has(h)) delete o[h];
      return o;
    });
  };
  const setPath = (o: any, p: string, v: any) => { const segs = p.split("."); let c = o; segs.slice(0, -1).forEach((s) => { c = c[s] ??= {}; }); c[segs[segs.length - 1]] = v; };

  class Q {
    _filter: any; _proj: any; _sort: any; _limit?: number; _skip?: number; _lean = false; _op: string; _update?: any; _opts: any;
    constructor(op: string, filter: any, proj?: any, update?: any, opts?: any) { this._op = op; this._filter = filter ?? {}; this._proj = proj; this._update = update; this._opts = opts ?? {}; }
    sort(s: any) { this._sort = s; return this; } limit(n: number) { this._limit = n; return this; } skip(n: number) { this._skip = n; return this; }
    select(s: any) { this._proj = s; return this; } lean() { this._lean = true; return this; } session() { return this; } exec() { return this.run(); }
    projection(p: any) { this._proj = p; return this; } setOptions(o: any) { Object.assign(this._opts, o); return this; } maxTimeMS() { return this; } hint() { return this; } collation() { return this; } read() { return this; }
    then(res: any, rej: any) { return this.run().then(res, rej); } catch(rej: any) { return this.run().catch(rej); } finally(f: any) { return this.run().finally(f); }
    cursor() { const self = this; return { async *[Symbol.asyncIterator]() { for (const d of await self.run()) yield d; } }; }
    async run(): Promise<any> {
      const out = (docs: any[]) => { const proj = project(docs, this._proj, true); return this._lean ? proj : proj.map((d) => toDocument(d)); };
      switch (this._op) {
        case "find": return out(selectRows(this._filter, { sort: this._sort, limit: this._limit, skip: this._skip }));
        case "findOne": { const r = selectRows(this._filter, { sort: this._sort, limit: 1 }); return r.length ? out(r)[0] : null; }
        case "count": return selectRows(this._filter).length;
        case "findOneAndUpdate": return M.__findOneAndUpdate(this);
        case "findOneAndDelete": { const r = selectRows(this._filter, { sort: this._sort, limit: 1 }); if (!r.length) return null; db.prepare(`DELETE FROM ${table} WHERE _id = ?`).run(normId(r[0]._id)); return out(r)[0]; }
        case "distinct": { const set = new Map<string, any>(); for (const d of selectRows(this._filter)) for (const v of getPath(d, this._opts.field).flat()) if (v !== undefined) set.set(JSON.stringify(norm(v)), v); return [...set.values()]; }
        default: throw new Error("shim: query op not supported " + this._op);
      }
    }
  }

  // ---------- writing ----------
  const insertDoc = (v: any) => {
    const id = normId(v._id);
    try { db.prepare(`INSERT INTO ${table} (_id, doc) VALUES (?, ?)`).run(id, serialize(v)); } catch (e: any) { wrapErr(e, pickKeyValue(schema, v)); }
  };
  const replaceDoc = (v: any) => { try { db.prepare(`UPDATE ${table} SET doc = ? WHERE _id = ?`).run(serialize(v), normId(v._id)); } catch (e: any) { wrapErr(e, pickKeyValue(schema, v)); } };
  const doUpdateOne = (filter: any, update: any, opts: any, many: boolean) => {
    const hit = selectRows(filter, { limit: many ? undefined : 1 });
    let matched = hit.length, modified = 0, upsertedId: any = null;
    if (!matched && opts.upsert) {
      const seed: any = {};
      for (const [k, v] of Object.entries(filter)) if (!k.startsWith("$") && !isPlain(v)) seed[k] = v; else if (!k.startsWith("$") && isPlain(v) && "$eq" in (v as any)) seed[k] = (v as any).$eq;
      const base = prepareNewLoose(seed);
      const u = hasOperators(update) ? update : { $set: update };
      const upd = applyUpdate(base, u, { schema, filter, known: (p: string) => p === "_id" || p === "__v" || specAt(schema, p.replace(/.$[w*]/g, ".$")) !== undefined, isInsert: true, arrayFilters: opts.arrayFilters, castFn: (p: string, val: any) => cast(specAt(schema, p), val) });
      const final = prepareNewLoose(upd, true);
      insertDoc(stored(final)); upsertedId = final._id; return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId };
    }
    for (const d of hit) {
      const before = JSON.stringify(stored(d));
      const u = hasOperators(update) ? update : { $set: update };
      applyUpdate(d, u, { schema, filter, known: (p: string) => p === "_id" || p === "__v" || specAt(schema, p.replace(/.$[w*]/g, ".$")) !== undefined, isInsert: false, arrayFilters: opts.arrayFilters, castFn: (p: string, val: any) => cast(specAt(schema, p), val) });
      for (const [k, cs] of Object.entries(schema.tree)) if (cs.kind === "array" && cs.of?.kind === "object" && Array.isArray(d[k])) for (const el of d[k]) if (isPlain(el) && !cs.of.noId && el._id === undefined) el._id = new ObjectId();
      if (JSON.stringify(stored(d)) !== before) { replaceDoc(stored(d)); modified++; }
    }
    return { acknowledged: true, matchedCount: matched, modifiedCount: modified, upsertedCount: 0, upsertedId };
  };
  function prepareNewLoose(data: any, withDefaults = false) {
    const spec: Spec = { kind: "object", children: schema.tree };
    const v = castObject(spec, data, true);
    if (data._id !== undefined) v._id = data._id; else if (!schema.tree._id) v._id = new ObjectId();
    if (withDefaults) { applyDefaults(spec, v, true, schema); if (v.__v === undefined) v.__v = 0; }
    return v;
  }

  // ---------- Model class ----------
  const M: any = function (this: any, data: any = {}) {
    const v = castObject({ kind: "object", children: schema.tree }, data, true);
    if (data._id !== undefined) v._id = data._id; else if (!schema.tree._id) v._id = new ObjectId();
    applyDefaults({ kind: "object", children: schema.tree }, v, true, schema);
    for (const [k, cs] of Object.entries(schema.tree)) if (cs.kind === "array" && cs.of?.kind === "object" && Array.isArray(v[k])) for (const el of v[k]) if (isPlain(el) && !cs.of.noId && el._id === undefined) el._id = new ObjectId();
    Object.assign(this, v);
    Object.defineProperty(this, "isNew", { value: true, writable: true, enumerable: false });
  };
  M.modelName = name; M.schema = schema;
  // Raw driver surface (what the app calls via Model.collection): no casting, no defaults, no hooks.
  const cursor = (f: any) => { let q: any = M.find(f ?? {}).lean(); const c: any = { sort: (s: any) => { q = q.sort(s); return c; }, limit: (n: number) => { q = q.limit(n); return c; }, skip: (n: number) => { q = q.skip(n); return c; }, project: () => c, toArray: () => q.then((x: any) => x) }; return c; };
  M.collection = {
    collectionName: coll, name: coll,
    findOne: (f?: any) => M.findOne(f ?? {}).lean().then((x: any) => x),
    find: (f?: any) => cursor(f),
    countDocuments: (f?: any) => M.countDocuments(f ?? {}),
    insertOne: async (d: any) => { const v = { ...d }; if (v._id === undefined) v._id = new ObjectId(); insertDoc(stored(v)); return { acknowledged: true, insertedId: v._id }; },
    insertMany: async (list: any[]) => { const ids: any[] = []; for (const d of list) { const v = { ...d }; if (v._id === undefined) v._id = new ObjectId(); insertDoc(stored(v)); ids.push(v._id); } return { acknowledged: true, insertedCount: ids.length, insertedIds: ids }; },
    updateOne: (f: any, u: any, o?: any) => M.updateOne(f, u, o),
    updateMany: (f: any, u: any, o?: any) => M.updateMany(f, u, o),
    deleteOne: (f: any) => M.deleteOne(f),
    deleteMany: (f?: any) => M.deleteMany(f ?? {}),
    indexes: async () => [],
    dropIndex: async () => ({ ok: 1 }),
  };
  M.prototype.constructor = M;
  M.prototype.toObject = function () { return clone({ ...this }); };
  M.prototype.toJSON = function () {
    const o: any = clone({ ...this }); const tf = schema.sets.toJSON;
    if (schema.opts?.versionKey === false || tf?.versionKey === false) delete o.__v;
    if (tf?.transform) { const r = tf.transform(this, o); return r ?? o; }
    return o;
  };
  M.prototype.get = function (p: string) { return getPath(this, p)[0]; };
  M.prototype.set = function (p: any, v?: any) { if (typeof p === "object") Object.assign(this, p); else (this as any)[p] = v; return this; };
  M.prototype.markModified = function () {};
  M.prototype.isModified = function () { return true; };
  M.prototype.populated = function () { return undefined; };
  M.prototype.save = async function () {
    const spec: Spec = { kind: "object", children: schema.tree };
    for (const h of schema.hooks["pre:save"] ?? []) await h.call(this);
    const v = castObject(spec, { ...this }, true); v._id = this._id; if (this.__v !== undefined) v.__v = this.__v;
    const errs: Record<string, any> = {}; validate(spec, v, "", errs); if (Object.keys(errs).length) throw new ValidationError(name, errs);
    if (this.isNew) { insertDoc(stored(v)); this.isNew = false; } else replaceDoc(stored(v));
    for (const h of schema.hooks["post:save"] ?? []) await h.call(this, this);
    return this;
  };
  M.prototype.deleteOne = async function () { db.prepare(`DELETE FROM ${table} WHERE _id = ?`).run(normId(this._id)); return { deletedCount: 1 }; };

  M.find = (f?: any, p?: any) => new Q("find", f, p);
  M.findOne = (f?: any, p?: any) => new Q("findOne", f, p);
  M.findById = (id: any, p?: any) => new Q("findOne", { _id: id }, p);
  M.countDocuments = (f?: any) => new Q("count", f);
  M.estimatedDocumentCount = () => new Q("count", {});
  M.exists = (f: any) => { const q = new Q("findOne", f, { _id: 1 }); q._lean = true; return q; };
  M.distinct = (field: string, f?: any) => new Q("distinct", f, undefined, undefined, { field });
  M.findOneAndUpdate = (f: any, u: any, o?: any) => new Q("findOneAndUpdate", f, o?.projection, u, o);
  M.findByIdAndUpdate = (id: any, u: any, o?: any) => new Q("findOneAndUpdate", { _id: id }, o?.projection, u, o);
  M.findOneAndDelete = (f: any) => new Q("findOneAndDelete", f);
  M.findByIdAndDelete = (id: any) => new Q("findOneAndDelete", { _id: id });
  M.__findOneAndUpdate = async (q: any) => {
    const o = q._opts ?? {}; const hit = selectRows(q._filter, { sort: q._sort, limit: 1 })[0];
    const wantNew = o.new === true || o.returnDocument === "after";
    const beforeSnapshot = hit ? hydrate(schema, stored(hit)) : null;
    const res = doUpdateOne(hit ? { _id: hit._id } : q._filter, q._update, o, false);
    let after: any = null;
    if (wantNew || !hit) after = hit ? selectRows({ _id: hit._id })[0] : res.upsertedId ? selectRows({ _id: res.upsertedId })[0] : null;
    const r = wantNew ? after : beforeSnapshot; if (!r) return null;
    const p = project([r], q._proj, true)[0]; return q._lean ? p : toDocument(p);
  };
  M.updateOne = (f: any, u: any, o?: any) => ({ then: (a: any, b: any) => Promise.resolve().then(() => doUpdateOne(f, u, o ?? {}, false)).then(a, b), exec() { return this.then((x: any) => x); } });
  M.updateMany = (f: any, u: any, o?: any) => ({ then: (a: any, b: any) => Promise.resolve().then(() => doUpdateOne(f, u, o ?? {}, true)).then(a, b), exec() { return this.then((x: any) => x); } });
  const delRes = (f: any, many: boolean) => { const hit = selectRows(f, { limit: many ? undefined : 1 }); const st = db.prepare(`DELETE FROM ${table} WHERE _id = ?`); db.transaction(() => hit.forEach((d) => st.run(normId(d._id))))(); return { acknowledged: true, deletedCount: hit.length }; };
  M.deleteOne = (f: any) => ({ then: (a: any, b: any) => Promise.resolve().then(() => delRes(f, false)).then(a, b), exec() { return this.then((x: any) => x); } });
  M.deleteMany = (f?: any) => ({ then: (a: any, b: any) => Promise.resolve().then(() => delRes(f ?? {}, true)).then(a, b), exec() { return this.then((x: any) => x); } });
  M.create = async (data: any, opts?: any) => {
    const many = Array.isArray(data); const list = many ? data : [data]; const out: any[] = [];
    for (const d of list) { const doc = new M(d); await doc.save(); out.push(doc); }
    return many ? out : out[0];
  };
  M.insertMany = async (list: any[]) => { const out: any[] = []; for (const d of list) { const v = prepareNew(d); insertDoc(stored(v)); out.push(toDocument(v)); } return out; };
  M.aggregate = (pipeline: any[]) => { const self: any = { _p: pipeline, session() { return self; }, exec: async () => runAggregate(selectRows({}), pipeline, hydrate.bind(null, schema)), then: (a: any, b: any) => self.exec().then(a, b) }; return self; };
  M.init = async () => {}; M.syncIndexes = async () => {}; M.createIndexes = async () => {}; M.ensureIndexes = async () => {};
  M.hydrate = (raw: any) => toDocument(hydrate(schema, raw));
  M.__table = table;
  buildIndexes();
  models[name] = M;
  return M;
}

function pickKeyValue(schema: Schema, v: any) { const o: any = {}; for (const ix of schema.indexes) if (ix.opts?.unique) for (const k of Object.keys(ix.fields)) o[k] = getPath(v, k)[0]; return o; }

// narrow with SQL when the filter has top-level scalar equality / $in on non-array fields; the JS matcher stays authoritative
function pushdown(schema: Schema, filter: any): { sql: string; params: any[] } {
  const parts: string[] = []; const params: any[] = [];
  for (const [k, v] of Object.entries(filter ?? {})) {
    if (k.startsWith("$")) continue;
    const spec = specAt(schema, k);
    const col = k === "_id" ? "_id" : `json_extract(doc,'${jpath(k)}')`;
    const prim = (x: any) => x instanceof ObjectId ? x.hex : x instanceof Date ? x.toISOString() : x;
    if (!spec || spec.kind === "array" || spec.kind === "mixed" || k.includes(".")) continue;
    if (!(spec.kind === "string" || spec.kind === "number" || spec.kind === "boolean" || spec.kind === "date" || k === "_id")) continue;
    if (v === null || v === undefined) continue;
    if (typeof v === "string" || typeof v === "number" || v instanceof Date || v instanceof ObjectId) { parts.push(`${col} = ?`); params.push(prim(v)); }
    else if (typeof v === "boolean") { parts.push(`${col} = ?`); params.push(v ? 1 : 0); }
    else if (isPlain(v) && Array.isArray((v as any).$in) && Object.keys(v as any).length === 1 && (v as any).$in.length && (v as any).$in.every((x: any) => x !== null && x !== undefined && typeof x !== "object" || x instanceof ObjectId || x instanceof Date)) { const arr = (v as any).$in.map(prim); parts.push(`${col} IN (${arr.map(() => "?").join(",")})`); params.push(...arr.map((x: any) => typeof x === "boolean" ? (x ? 1 : 0) : x)); }
  }
  return { sql: parts.join(" AND "), params };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ mongoose facade â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const models: Record<string, any> = {};
const conn: any = new EventEmitter();
conn.readyState = 1; conn.name = "shim"; conn.models = models;
conn.useDb = () => conn; conn.model = (n: string, s: Schema, c?: string) => model(n, s, c); conn.close = async () => {}; conn.asPromise = async () => conn;
conn.db = { admin: () => ({ ping: async () => ({ ok: 1 }) }), collection: () => { throw new Error("shim: connection.db.collection() is not supported"); } };
const mongoose: any = {
  Schema, model, models, connection: conn, Types: { ObjectId, Mixed }, isValidObjectId: (v: any) => ObjectId.isValid(v),
  connect: async (_url?: string) => { setTimeout(() => conn.emit("open"), 0); return mongoose; }, disconnect: async () => {}, set: () => mongoose,
  createConnection: () => conn, ObjectId, Mixed,
};
mongoose.Schema.Types = { Mixed, ObjectId: ObjectIdType };
export default mongoose;
export { mongoose };
export type Connection = any; export type Model<T = any> = any;
export const connection = conn;
