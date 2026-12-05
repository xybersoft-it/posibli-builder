// THROWAWAY. Prisma client extension: make SQLite REAL-backed Decimal behave like Postgres numeric(p,s)
// (round half away from zero to the column scale on write, and again on every read / aggregate).
import Decimal from "decimal.js";
export function makeMoneyExtension(Prisma, meta) {
  // meta: { scales: { Model: { field: scale } }, relations: { Model: { field: TargetModel } } }
  const round = (v, scale) => v == null ? v : new Prisma.Decimal(v.toString()).toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP);
  const isDec = (v) => Prisma.Decimal.isDecimal(v);
  const writeField = (v, scale) => {
    if (v == null) return v;
    if (isDec(v) || typeof v === "number" || typeof v === "string") return round(v, scale);
    if (typeof v === "object" && "set" in v) return { ...v, set: round(v.set, scale) };
    return v; // increment/decrement/multiply/divide: arithmetic left to the DB, rounded on read
  };
  const walkData = (model, data) => {
    if (Array.isArray(data)) return data.map((d) => walkData(model, d));
    if (!data || typeof data !== "object") return data;
    const out = { ...data };
    for (const [k, v] of Object.entries(data)) {
      const sc = meta.scales[model]?.[k]; const rel = meta.relations[model]?.[k];
      if (sc !== undefined) out[k] = writeField(v, sc);
      else if (rel) out[k] = walkNested(rel, v);
    }
    return out;
  };
  const walkNested = (target, v) => {
    if (!v || typeof v !== "object") return v; const o = { ...v };
    for (const op of ["create", "createMany", "connectOrCreate", "update", "upsert", "updateMany"]) if (o[op] !== undefined) {
      const x = o[op];
      o[op] = Array.isArray(x) ? x.map((y) => walkOp(target, op, y)) : walkOp(target, op, x);
    }
    return o;
  };
  const walkOp = (target, op, x) => {
    if (op === "create") return walkData(target, x);
    if (op === "createMany") return { ...x, data: walkData(target, x.data) };
    if (op === "connectOrCreate") return { ...x, create: walkData(target, x.create) };
    if (op === "update") return x.data ? { ...x, data: walkData(target, x.data) } : walkData(target, x);
    if (op === "upsert") return { ...x, create: walkData(target, x.create), update: walkData(target, x.update) };
    if (op === "updateMany") return { ...x, data: walkData(target, x.data) };
    return x;
  };
  const walkResult = (model, r) => {
    if (Array.isArray(r)) return r.map((x) => walkResult(model, x));
    if (!r || typeof r !== "object" || isDec(r) || r instanceof Date) return r;
    const out = { ...r };
    for (const [k, v] of Object.entries(r)) {
      const sc = meta.scales[model]?.[k]; const rel = meta.relations[model]?.[k];
      if (sc !== undefined && isDec(v)) out[k] = round(v, sc);
      else if (rel && v && typeof v === "object") out[k] = walkResult(rel, v);
      else if (/^_(sum|avg|min|max)$/.test(k) && v && typeof v === "object") out[k] = Object.fromEntries(Object.entries(v).map(([f, x]) => [f, meta.scales[model]?.[f] !== undefined && isDec(x) ? round(x, meta.scales[model][f]) : x]));
    }
    return out;
  };
  return Prisma.defineExtension({
    name: "sqlite-money",
    query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      const a = { ...args };
      if (a.data !== undefined) a.data = walkData(model, a.data);
      if (a.create !== undefined) a.create = walkData(model, a.create);
      if (a.update !== undefined) a.update = walkData(model, a.update);
      return walkResult(model, await query(a));
    } } },
  });
}
