// Desktop data layer (sub-project A).
import { matches, getPath, deepEqual, isPlain, clone, cmp, norm } from "./query";

export const hasOperators = (u: any) => isPlain(u) && Object.keys(u).some((k) => k.startsWith("$"));

interface Ctx { schema: any; known: (path: string) => boolean; isInsert: boolean; arrayFilters?: any[]; filter?: any; castFn: (path: string, v: any) => any }

/** Concrete segment lists for a path that may contain `$`, `$[]` and `$[name]`. */
function expand(doc: any, segs: string[], ctx: Ctx): string[][] {
  const out: string[][] = [];
  const walk = (cur: any, i: number, acc: string[]) => {
    if (i === segs.length) { out.push(acc); return; }
    const s = segs[i];
    if (s === "$[]" || s === "$") {
      if (!Array.isArray(cur)) return;
      if (s === "$[]") cur.forEach((_, idx) => walk(cur[idx], i + 1, [...acc, String(idx)]));
      else { const idx = positionalIndex(doc, acc, ctx); if (idx >= 0) walk(cur[idx], i + 1, [...acc, String(idx)]); }
      return;
    }
    const m = /^\$\[(\w+)\]$/.exec(s);
    if (m) {
      if (!Array.isArray(cur)) return;
      const f = (ctx.arrayFilters ?? []).filter((af) => Object.keys(af).some((k) => k === m[1] || k.startsWith(m[1] + ".")));
      if (!f.length) throw new Error(`No array filter found for identifier '${m[1]}' in path`);
      cur.forEach((el, idx) => {
        const ok = f.every((af) => matches(typeof el === "object" && el !== null ? { [m[1]]: el } : { [m[1]]: el }, af));
        if (ok) walk(el, i + 1, [...acc, String(idx)]);
      });
      return;
    }
    walk(cur === null || cur === undefined ? undefined : cur[s], i + 1, [...acc, s]);
  };
  walk(doc, 0, []);
  return out;
}
/** `$` = index of the first array element that satisfied the query on that array's path. */
function positionalIndex(doc: any, prefix: string[], ctx: Ctx): number {
  const arr = getPath(doc, prefix.join("."))[0]; if (!Array.isArray(arr)) return -1;
  const base = prefix.filter((p) => !/^\d+$/.test(p)).join(".");
  const conds = Object.entries(ctx.filter ?? {}).filter(([k]) => k === base || k.startsWith(base + "."));
  if (!conds.length) return arr.length ? 0 : -1;
  return arr.findIndex((el) => conds.every(([k, c]) => matches(k === base ? { [base.split(".").pop()!]: el } : { __el: el }, k === base ? { [base.split(".").pop()!]: c } : { ["__el" + k.slice(base.length)]: c })));
}

function parent(doc: any, segs: string[], create: boolean): { holder: any; key: string } | null {
  let cur = doc;
  for (let i = 0; i < segs.length - 1; i++) {
    const s = segs[i];
    if (cur[s] === undefined || cur[s] === null) { if (!create) return null; cur[s] = /^\d+$/.test(segs[i + 1]) ? [] : {}; }
    cur = cur[s]; if (typeof cur !== "object") return null;
  }
  return { holder: cur, key: segs[segs.length - 1] };
}

export function applyUpdate(doc: any, update: any, ctx: Ctx): any {
  ctx = { ...ctx, filter: (ctx as any).filter };
  for (const [opName, spec] of Object.entries(update)) {
    if (opName === "$setOnInsert" && !ctx.isInsert) continue;
    for (const [path, rawVal] of Object.entries(spec as any)) {
      const targets = expand(doc, path.split("."), ctx);
      for (const segs of targets) {
        const castPath = path; const target = parent(doc, segs, opName === "$set" || opName === "$setOnInsert" || opName === "$inc" || opName === "$push" || opName === "$addToSet" || opName === "$min" || opName === "$max" || opName === "$mul");
        if (!target) continue;
        const { holder, key } = target; const cur = holder[key];
        const c = (v: any) => ctx.castFn(castPath.replace(/\.\$\[\w*\]|\.\$/g, ".$"), v);
        switch (opName) {
          case "$set": case "$setOnInsert": {
            // strict mode: a path the schema does not know is dropped
            if (!ctx.known(castPath)) break;
            holder[key] = clone(c(rawVal)); break;
          }
          case "$unset": if (Array.isArray(holder)) holder[Number(key)] = null; else delete holder[key]; break;
          case "$inc": { if (!ctx.known(castPath)) break; const n = Number(rawVal); holder[key] = (typeof cur === "number" ? cur : 0) + n; break; }
          case "$mul": holder[key] = (typeof cur === "number" ? cur : 0) * Number(rawVal); break;
          case "$min": if (cur === undefined || cmp(rawVal, cur) < 0) holder[key] = clone(c(rawVal)); break;
          case "$max": if (cur === undefined || cmp(rawVal, cur) > 0) holder[key] = clone(c(rawVal)); break;
          case "$push": {
            if (!ctx.known(castPath)) break;
            const arr = Array.isArray(cur) ? cur : (holder[key] = []);
            let items = isPlain(rawVal) && "$each" in (rawVal as any) ? (rawVal as any).$each : [rawVal];
            items = items.map((x: any) => clone(ctx.castFn(castPath + ".$", x)));
            if (isPlain(rawVal) && (rawVal as any).$position !== undefined) arr.splice((rawVal as any).$position, 0, ...items); else arr.push(...items);
            if (isPlain(rawVal) && (rawVal as any).$sort !== undefined) { const s = (rawVal as any).$sort; arr.sort((a: any, b: any) => { if (typeof s === "number") return cmp(a, b) * s; for (const [k, d] of Object.entries(s)) { const r = cmp(getPath(a, k)[0], getPath(b, k)[0]); if (r) return r * (d as number); } return 0; }); }
            if (isPlain(rawVal) && (rawVal as any).$slice !== undefined) { const n = (rawVal as any).$slice; const kept = n >= 0 ? arr.slice(0, n) : arr.slice(n); arr.length = 0; arr.push(...kept); }
            break;
          }
          case "$addToSet": {
            if (!ctx.known(castPath)) break;
            const arr = Array.isArray(cur) ? cur : (holder[key] = []);
            const items = isPlain(rawVal) && "$each" in (rawVal as any) ? (rawVal as any).$each : [rawVal];
            for (const x of items) { const v = clone(ctx.castFn(castPath + ".$", x)); if (!arr.some((y: any) => deepEqual(y, v))) arr.push(v); }
            break;
          }
          case "$pull": {
            if (!Array.isArray(cur)) break;
            const cond = rawVal;
            const keep = cur.filter((el: any) => {
              if (isPlain(cond) && Object.keys(cond as any).length && !Object.keys(cond as any).every((k) => k.startsWith("$"))) return !(isPlain(el) && matches(el, cond));
              if (isPlain(cond) && Object.keys(cond as any).every((k) => k.startsWith("$"))) return !matches({ v: el }, { v: cond });
              return !deepEqual(el, cond);
            });
            cur.length = 0; cur.push(...keep); break;
          }
          case "$pop": if (Array.isArray(cur)) { (rawVal as number) === -1 ? cur.shift() : cur.pop(); } break;
          case "$currentDate": holder[key] = new Date(); break;
          case "$rename": { const to = String(rawVal); if (cur !== undefined) { delete holder[key]; const t = parent(doc, to.split("."), true)!; t.holder[t.key] = cur; } break; }
          default: throw new Error("shim: update operator not supported: " + opName);
        }
      }
    }
  }
  return doc;
}

void norm;
