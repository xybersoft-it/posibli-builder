// Desktop data layer (sub-project A).
export const isPlain = (v: any): boolean => v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof RegExp) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/** ObjectId -> hex, Date -> ISO string; everything else unchanged. Makes stored (JSON) and live values comparable. */
export function norm(v: any): any {
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === "object" && typeof v.toHexString === "function") return v.toHexString();
  return v;
}
export function clone<T>(v: T): T {
  if (v === null || typeof v !== "object") return v;
  if (v instanceof Date) return new Date(v.getTime()) as any;
  if (typeof (v as any).toHexString === "function") return v;
  if (Array.isArray(v)) return v.map(clone) as any;
  const o: any = {}; for (const [k, x] of Object.entries(v)) o[k] = clone(x); return o;
}
export function deepEqual(a: any, b: any): boolean {
  a = norm(a); b = norm(b);
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return (a ?? null) === (b ?? null);
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (typeof a === "object") { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k])); }
  return false;
}
const rank = (v: any) => v === undefined || v === null ? 0 : typeof v === "number" ? 1 : typeof v === "string" ? 2 : Array.isArray(v) ? 4 : typeof v === "object" ? 3 : typeof v === "boolean" ? 5 : 6;
export function cmp(a: any, b: any): number {
  a = norm(a); b = norm(b);
  const ra = rank(a), rb = rank(b); if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 4) { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; } return a.length - b.length; }
  if (ra === 3) return JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Values reachable at `path`, traversing arrays implicitly like MongoDB. [] means the path does not exist. */
export function getPath(doc: any, path: string): any[] {
  const segs = path.split(".");
  const walk = (v: any, i: number): any[] => {
    if (i === segs.length) return [v];
    if (v === null || v === undefined) return [];
    const s = segs[i];
    if (Array.isArray(v)) {
      if (/^\d+$/.test(s)) return v[Number(s)] === undefined ? [] : walk(v[Number(s)], i + 1);
      return v.flatMap((el) => (el !== null && typeof el === "object" ? walk(el, i) : []));
    }
    if (typeof v !== "object") return [];
    if (!(s in v) || v[s] === undefined) return [];
    return walk(v[s], i + 1);
  };
  return walk(doc, 0);
}

const typeOf = (v: any) => v === null ? "null" : Array.isArray(v) ? "array" : v instanceof Date ? "date" : typeof v === "number" ? (Number.isInteger(v) ? "int" : "double") : typeof v === "boolean" ? "bool" : typeof v === "string" ? "string" : "object";
function eqScalar(c: any, t: any): boolean {
  if (t instanceof RegExp) return typeof c === "string" && t.test(c);
  return deepEqual(c, t);
}
/** candidate list from getPath; array leaves match either as a whole or by element */
function eqAny(cands: any[], t: any): boolean {
  if (t === null || t === undefined) return cands.length === 0 || cands.some((c) => c === null || c === undefined);
  return cands.some((c) => eqScalar(c, t) || (Array.isArray(c) && c.some((x) => eqScalar(x, t))));
}
const flatCands = (cands: any[]) => cands.flatMap((c) => Array.isArray(c) ? [c, ...c] : [c]);
function ordered(cands: any[], t: any, test: (c: number) => boolean): boolean {
  const tn = norm(t);
  return flatCands(cands).some((c) => { c = norm(c); if (c === null || c === undefined || Array.isArray(c)) return false; if (typeof c !== typeof tn) return false; if (typeof c === "object") return false; return test(cmp(c, tn)); });
}
function opMatch(cands: any[], op: string, val: any, parentOps: any): boolean {
  switch (op) {
    case "$eq": return eqAny(cands, val);
    case "$ne": return !eqAny(cands, val);
    case "$in": return (val as any[]).some((x) => eqAny(cands, x));
    case "$nin": return !(val as any[]).some((x) => eqAny(cands, x));
    case "$gt": return ordered(cands, val, (c) => c > 0);
    case "$gte": return ordered(cands, val, (c) => c >= 0);
    case "$lt": return ordered(cands, val, (c) => c < 0);
    case "$lte": return ordered(cands, val, (c) => c <= 0);
    case "$exists": return (cands.length > 0) === !!val;
    case "$regex": { const re = val instanceof RegExp ? val : new RegExp(val, parentOps.$options ?? ""); return flatCands(cands).some((c) => typeof c === "string" && re.test(c)); }
    case "$options": return true;
    case "$size": return cands.some((c) => Array.isArray(c) && c.length === val);
    case "$all": return cands.some((c) => Array.isArray(c) && (val as any[]).every((x) => c.some((y: any) => deepEqual(y, x))));
    case "$type": { const want = Array.isArray(val) ? val : [val]; return flatCands(cands).some((c) => want.some((w) => typeOf(c) === w || (w === "number" && (typeOf(c) === "int" || typeOf(c) === "double")) || (w === "object" && typeOf(c) === "object")) ); }
    case "$not": return !fieldCond(cands, val);
    case "$elemMatch": return cands.some((c) => Array.isArray(c) && c.some((el) => (isPlain(val) && Object.keys(val).some((k) => !k.startsWith("$") || k === "$and" || k === "$or")) ? (isPlain(el) ? matches(el, val) : false) : fieldCond([el], val)));
    default: throw new Error("shim: query operator not supported: " + op);
  }
}
function fieldCond(cands: any[], cond: any): boolean {
  if (cond instanceof RegExp) return flatCands(cands).some((c) => typeof c === "string" && cond.test(c));
  if (isPlain(cond) && Object.keys(cond).length && Object.keys(cond).every((k) => k.startsWith("$"))) return Object.entries(cond).every(([op, v]) => opMatch(cands, op, v, cond));
  return eqAny(cands, cond);
}
export function matches(doc: any, filter: any): boolean {
  if (!filter) return true;
  for (const [k, cond] of Object.entries(filter)) {
    if (k === "$and") { if (!(cond as any[]).every((f) => matches(doc, f))) return false; continue; }
    if (k === "$or") { if (!(cond as any[]).some((f) => matches(doc, f))) return false; continue; }
    if (k === "$nor") { if ((cond as any[]).some((f) => matches(doc, f))) return false; continue; }
    if (k === "$expr") { if (!evalExpr(cond, doc)) return false; continue; }
    if (k.startsWith("$")) throw new Error("shim: top-level query operator not supported: " + k);
    if (!fieldCond(getPath(doc, k), cond)) return false;
  }
  return true;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ aggregation expressions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export function evalExpr(e: any, doc: any, vars: Record<string, any> = {}): any {
  if (typeof e === "string") {
    if (e.startsWith("$$")) { const [n, ...rest] = e.slice(2).split("."); const base = n === "ROOT" || n === "CURRENT" ? doc : vars[n]; return rest.length ? getPath(base, rest.join("."))[0] : base; }
    if (e.startsWith("$")) { const v = getPath(doc, e.slice(1)); return v.length > 1 ? v : v[0]; }
    return e;
  }
  if (Array.isArray(e)) return e.map((x) => evalExpr(x, doc, vars));
  if (e instanceof Date || e === null || typeof e !== "object" || typeof e.toHexString === "function") return e;
  const keys = Object.keys(e);
  if (keys.length === 1 && keys[0].startsWith("$")) return op(keys[0], e[keys[0]], doc, vars);
  const o: any = {}; for (const k of keys) o[k] = evalExpr(e[k], doc, vars); return o;
}
const num = (v: any) => v === null || v === undefined ? null : Number(v);
function op(name: string, a: any, doc: any, vars: any): any {
  const args = () => (Array.isArray(a) ? a : [a]).map((x) => evalExpr(x, doc, vars));
  switch (name) {
    case "$literal": return a;
    case "$sum": case "$add": return args().flat().reduce((s: number, v: any) => (typeof v === "number" ? s + v : s), 0);
    case "$subtract": { const [x, y] = args(); return x == null || y == null ? null : (x instanceof Date ? x.getTime() : x) - (y instanceof Date ? y.getTime() : y); }
    case "$multiply": return args().reduce((s: number, v: any) => s * Number(v), 1);
    case "$divide": { const [x, y] = args(); return y ? x / y : null; }
    case "$mod": { const [x, y] = args(); return x % y; }
    case "$abs": return Math.abs(args()[0]);
    case "$round": { const [x, p = 0] = args(); const f = 10 ** p; return Math.round(x * f) / f; }
    case "$ifNull": { const r = args(); for (const v of r.slice(0, -1)) if (v !== null && v !== undefined) return v; return r[r.length - 1]; }
    case "$cond": { const [c, t, f] = Array.isArray(a) ? a : [a.if, a.then, a.else]; return evalExpr(evalExpr(c, doc, vars) ? t : f, doc, vars); }
    case "$size": { const v = args()[0]; return Array.isArray(v) ? v.length : null; }
    case "$eq": { const [x, y] = args(); return deepEqual(x, y); }
    case "$ne": { const [x, y] = args(); return !deepEqual(x, y); }
    case "$gt": { const [x, y] = args(); return cmp(x, y) > 0; }
    case "$gte": { const [x, y] = args(); return cmp(x, y) >= 0; }
    case "$lt": { const [x, y] = args(); return cmp(x, y) < 0; }
    case "$lte": { const [x, y] = args(); return cmp(x, y) <= 0; }
    case "$and": return args().every(Boolean);
    case "$or": return args().some(Boolean);
    case "$not": return !args()[0];
    case "$in": { const [x, arr] = args(); return Array.isArray(arr) && arr.some((y) => deepEqual(x, y)); }
    case "$concat": return args().join("");
    case "$toString": return args()[0] == null ? null : String(args()[0]);
    case "$toLower": return String(args()[0] ?? "").toLowerCase();
    case "$toUpper": return String(args()[0] ?? "").toUpperCase();
    case "$arrayElemAt": { const [arr, i] = args(); return Array.isArray(arr) ? arr[i < 0 ? arr.length + i : i] : undefined; }
    case "$max": return args().flat().filter((v: any) => v != null).reduce((m: any, v: any) => (m === undefined || cmp(v, m) > 0 ? v : m), undefined) ?? null;
    case "$min": return args().flat().filter((v: any) => v != null).reduce((m: any, v: any) => (m === undefined || cmp(v, m) < 0 ? v : m), undefined) ?? null;
    default: throw new Error("shim: expression operator not supported: " + name);
  }
}
export { num };
