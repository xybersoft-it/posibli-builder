// Desktop data layer (sub-project A).
import { matches, evalExpr, getPath, cmp, deepEqual, clone, norm } from "./query";

export function aggregate(docs: any[], pipeline: any[], _hydrate?: (raw: any) => any): any[] {
  let cur = docs.map((d) => clone(d));
  for (const stage of pipeline) {
    const [name] = Object.keys(stage); const arg = stage[name];
    switch (name) {
      case "$match": cur = cur.filter((d) => matches(d, arg)); break;
      case "$sort": cur = cur.map((d, i) => [d, i] as const).sort((a, b) => { for (const [k, dir] of Object.entries(arg)) { const c = cmp(getPath(a[0], k)[0], getPath(b[0], k)[0]); if (c) return c * (dir as number); } return a[1] - b[1]; }).map((x) => x[0]); break;
      case "$limit": cur = cur.slice(0, arg); break;
      case "$skip": cur = cur.slice(arg); break;
      case "$count": cur = [{ [arg]: cur.length }]; break;
      case "$addFields": case "$set": cur = cur.map((d) => { const o = { ...d }; for (const [k, e] of Object.entries(arg)) setDeep(o, k, evalExpr(e, d)); return o; }); break;
      case "$unset": { const keys = Array.isArray(arg) ? arg : [arg]; cur = cur.map((d) => { const o = { ...d }; for (const k of keys) delete (o as any)[k]; return o; }); break; }
      case "$project": cur = cur.map((d) => { const o: any = {}; const inc = Object.entries(arg).filter(([, v]) => v === 1 || v === true || (typeof v === "object" || typeof v === "string")); if (!inc.length) { Object.assign(o, d); for (const [k, v] of Object.entries(arg)) if (v === 0) delete o[k]; return o; } if ((arg as any)._id !== 0) o._id = d._id; for (const [k, v] of inc) o[k] = v === 1 || v === true ? getPath(d, k)[0] : evalExpr(v, d); return o; }); break;
      case "$unwind": { const path = (typeof arg === "string" ? arg : arg.path).slice(1); const out: any[] = []; for (const d of cur) { const v = getPath(d, path)[0]; if (Array.isArray(v)) for (const el of v) out.push({ ...d, [path]: el }); else if (v !== undefined && v !== null) out.push(d); else if (arg.preserveNullAndEmptyArrays) out.push(d); } cur = out; break; }
      case "$group": cur = group(cur, arg); break;
      default: throw new Error("shim: aggregation stage not supported: " + name);
    }
  }
  return cur;
}
function setDeep(o: any, path: string, v: any) { const s = path.split("."); let c = o; s.slice(0, -1).forEach((k) => { c = c[k] ??= {}; }); c[s[s.length - 1]] = v; }
function group(docs: any[], spec: any): any[] {
  const buckets = new Map<string, { id: any; docs: any[] }>();
  for (const d of docs) { const id = evalExpr(spec._id, d); const k = JSON.stringify(norm(id) ?? null); if (!buckets.has(k)) buckets.set(k, { id, docs: [] }); buckets.get(k)!.docs.push(d); }
  return [...buckets.values()].map(({ id, docs }) => {
    const out: any = { _id: id ?? null };
    for (const [field, acc] of Object.entries(spec)) {
      if (field === "_id") continue;
      const [op] = Object.keys(acc as any); const e = (acc as any)[op];
      const vals = () => docs.map((d) => evalExpr(e, d));
      switch (op) {
        case "$sum": out[field] = vals().reduce((s: number, v: any) => (typeof v === "number" ? s + v : s), 0); break;
        case "$avg": { const v = vals().filter((x: any) => typeof x === "number"); out[field] = v.length ? v.reduce((a: number, b: number) => a + b, 0) / v.length : null; break; }
        case "$min": out[field] = vals().filter((x: any) => x != null).reduce((m: any, x: any) => (m === undefined || cmp(x, m) < 0 ? x : m), undefined) ?? null; break;
        case "$max": out[field] = vals().filter((x: any) => x != null).reduce((m: any, x: any) => (m === undefined || cmp(x, m) > 0 ? x : m), undefined) ?? null; break;
        case "$first": out[field] = vals()[0] ?? null; break;
        case "$last": out[field] = vals().slice(-1)[0] ?? null; break;
        case "$push": out[field] = vals(); break;
        case "$addToSet": { const r: any[] = []; for (const v of vals()) if (!r.some((x) => deepEqual(x, v))) r.push(v); out[field] = r; break; }
        case "$count": out[field] = docs.length; break;
        default: throw new Error("shim: $group accumulator not supported: " + op);
      }
    }
    return out;
  });
}
