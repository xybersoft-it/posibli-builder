// Desktop data layer (sub-project A).
import { describe, it, expect, beforeAll } from "vitest";
import mongoose from "./mongoose";

const itemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  owner_id: { type: String, required: true, index: true },
  item_name: { type: String, required: true },
  code: String,
  active: { type: Boolean, default: true },
  tags: [String],
  made_at: { type: Date, default: Date.now },
  meta: mongoose.Schema.Types.Mixed,
  kind: { type: String, enum: ["a", "b"], default: "a" },
  variants: [{
    variant_id: String,
    sku: String,
    price: Number,
    stores: [{ store_id: String, stock: Number, _id: false }],
  }],
  secret: { type: String, select: false },
});
itemSchema.index({ id: 1, owner_id: 1 }, { unique: true });
itemSchema.index({ owner_id: 1, code: 1 }, { unique: true, partialFilterExpression: { code: { $exists: true } } });
itemSchema.set("toJSON", { versionKey: false, transform: (_d: any, ret: any) => { delete ret._id; return ret; } });
const Item: any = mongoose.model("Item", itemSchema);

const mk = (over: any = {}) => ({ id: "i" + Math.random().toString(36).slice(2, 8), owner_id: "o1", item_name: "Widget", ...over });

describe("mongoose shim", () => {
  beforeAll(async () => { await Item.deleteMany({}); });

  it("create applies defaults, ids, strict mode, casts, and returns a document with toJSON transform", async () => {
    const d = await Item.create(mk({ unknown: "dropped", variants: [{ variant_id: "v1", price: "12.5", stores: [{ store_id: "s1", stock: 3 }] }] }));
    expect(d.active).toBe(true); expect(d.kind).toBe("a"); expect(d.tags).toEqual([]);
    expect(d.made_at).toBeInstanceOf(Date); expect(d.unknown).toBeUndefined();
    expect(d.variants[0].price).toBe(12.5); expect(String(d.variants[0]._id)).toMatch(/^[0-9a-f]{24}$/); expect(d.variants[0].stores[0]._id).toBeUndefined();
    const j = d.toJSON(); expect(j._id).toBeUndefined(); expect(j.__v).toBeUndefined(); expect(j.item_name).toBe("Widget");
  });

  it("validation errors and E11000 duplicate keys have Mongo's shape", async () => {
    await expect(Item.create({ owner_id: "o1" })).rejects.toMatchObject({ name: "ValidationError" });
    await expect(Item.create(mk({ kind: "zzz" }))).rejects.toMatchObject({ name: "ValidationError" });
    const a = mk(); await Item.create(a);
    await expect(Item.create(a)).rejects.toMatchObject({ code: 11000 });
  });

  it("partial unique index only applies where the field exists", async () => {
    await Item.create(mk({ owner_id: "p1" })); await Item.create(mk({ owner_id: "p1" })); // no code: allowed twice
    await Item.create(mk({ owner_id: "p1", code: "X" }));
    await expect(Item.create(mk({ owner_id: "p1", code: "X" }))).rejects.toMatchObject({ code: 11000 });
  });

  it("query operators: $in $ne $regex/$options $or $exists $gte/$lte $size $elemMatch, dotted array paths, null equality", async () => {
    await Item.deleteMany({ owner_id: "q1" });
    await Item.create([mk({ owner_id: "q1", item_name: "Alpha", tags: ["x", "y"], variants: [{ sku: "A1", price: 5 }, { sku: "A2", price: 15 }] }),
      mk({ owner_id: "q1", item_name: "beta", tags: ["y"], active: false }), mk({ owner_id: "q1", item_name: "Gamma", meta: { n: 3 } })]);
    const names = async (f: any) => (await Item.find({ owner_id: "q1", ...f }).sort({ item_name: 1 }).lean()).map((x: any) => x.item_name);
    expect(await names({ item_name: { $in: ["Alpha", "Gamma"] } })).toEqual(["Alpha", "Gamma"]);
    expect(await names({ active: { $ne: false } })).toEqual(["Alpha", "Gamma"]);
    expect(await names({ item_name: { $regex: "^AL", $options: "i" } })).toEqual(["Alpha"]);
    expect(await names({ $or: [{ item_name: "beta" }, { tags: "x" }] })).toEqual(["Alpha", "beta"]);
    expect(await names({ tags: "y" })).toEqual(["Alpha", "beta"]);
    expect(await names({ "variants.sku": "A2" })).toEqual(["Alpha"]);
    expect(await names({ variants: { $elemMatch: { sku: "A1", price: { $lte: 5 } } } })).toEqual(["Alpha"]);
    expect(await names({ "variants.price": { $gte: 10 } })).toEqual(["Alpha"]);
    expect(await names({ tags: { $size: 2 } })).toEqual(["Alpha"]);
    expect(await names({ "meta.n": { $exists: true } })).toEqual(["Gamma"]);
    expect(await names({ "meta.n": null })).toEqual(["Alpha", "beta"]);
    expect(await Item.countDocuments({ owner_id: "q1" })).toBe(3);
    expect(await Item.exists({ owner_id: "q1", item_name: "beta" })).toBeTruthy();
    expect(await Item.exists({ owner_id: "q1", item_name: "nope" })).toBeNull();
    expect((await Item.find({ owner_id: "q1" }).sort({ item_name: -1 }).limit(1).skip(1).lean())[0].item_name).toBe("Gamma");
  });

  it("select:false fields are hidden unless asked; projection works", async () => {
    await Item.deleteMany({ owner_id: "sel" });
    await Item.create(mk({ owner_id: "sel", secret: "s3" }));
    expect((await Item.findOne({ owner_id: "sel" }).lean()).secret).toBeUndefined();
    expect((await Item.findOne({ owner_id: "sel" }).select("+secret").lean()).secret).toBe("s3");
    const p = await Item.findOne({ owner_id: "sel" }, { item_name: 1 }).lean(); expect(Object.keys(p).sort()).toEqual(["_id", "item_name"]);
  });

  it("update operators: $set $inc $push($each/$slice) $pull $addToSet $unset, with dates cast", async () => {
    const it = mk({ owner_id: "u1", tags: ["a"], meta: { c: 1 } }); await Item.create(it);
    const f = { id: it.id, owner_id: "u1" };
    await Item.updateOne(f, { $set: { item_name: "N", made_at: "2026-01-02T00:00:00.000Z", "meta.c": 2 }, $push: { tags: { $each: ["b", "c", "d"], $slice: 3 } }, $unset: { active: "" } });
    let d = await Item.findOne(f).lean();
    expect(d.item_name).toBe("N"); expect(d.made_at).toBeInstanceOf(Date); expect(d.tags).toEqual(["a", "b", "c"]); expect(d.active).toBeUndefined(); expect(d.meta.c).toBe(2);
    await Item.updateOne(f, { $pull: { tags: "b" }, $addToSet: { tags: { $each: ["a", "z"] } } });
    expect((await Item.findOne(f).lean()).tags).toEqual(["a", "c", "z"]);
    const r = await Item.updateMany({ owner_id: "u1" }, { $set: { kind: "b" } }); expect(r.matchedCount).toBeGreaterThan(0); expect(r.modifiedCount).toBe(r.matchedCount);
    const r2 = await Item.updateOne({ id: "nope", owner_id: "u1" }, { $set: { kind: "b" } }); expect(r2.matchedCount).toBe(0);
  });

  it("positional updates: `$`, `$[]` and `$[id]` with arrayFilters on nested arrays", async () => {
    const it = mk({ owner_id: "pos", variants: [
      { variant_id: "v1", price: 1, stores: [{ store_id: "s1", stock: 5 }, { store_id: "s2", stock: 6 }] },
      { variant_id: "v2", price: 2, stores: [{ store_id: "s1", stock: 7 }] }] });
    await Item.create(it);
    await Item.updateOne({ id: it.id, owner_id: "pos", "variants.variant_id": "v2" }, { $set: { "variants.$.price": 20 } });
    await Item.updateOne({ id: it.id, owner_id: "pos" }, { $inc: { "variants.$[v].stores.$[s].stock": -2 } }, { arrayFilters: [{ "v.variant_id": "v1" }, { "s.store_id": "s2" }] });
    await Item.updateOne({ id: it.id, owner_id: "pos" }, { $set: { "variants.$[].sku": "ALL" } });
    const d = await Item.findOne({ id: it.id, owner_id: "pos" }).lean();
    expect(d.variants.map((v: any) => v.price)).toEqual([1, 20]);
    expect(d.variants[0].stores.map((s: any) => s.stock)).toEqual([5, 4]);
    expect(d.variants.map((v: any) => v.sku)).toEqual(["ALL", "ALL"]);
  });

  it("findOneAndUpdate: new/upsert/setOnInsert, returns the pre-image by default", async () => {
    const f = { id: "fau1", owner_id: "fau" }; await Item.deleteMany({ owner_id: "fau" });
    const created = await Item.findOneAndUpdate(f, { $set: { item_name: "Up" }, $setOnInsert: { kind: "b" } }, { upsert: true, new: true });
    expect(created.item_name).toBe("Up"); expect(created.kind).toBe("b"); expect(created.active).toBe(true);
    const before = await Item.findOneAndUpdate(f, { $set: { item_name: "Up2" } });
    expect(before.item_name).toBe("Up");
    const after = await Item.findOneAndUpdate(f, { $inc: { "meta.n": 1 } }, { new: true }); expect(after.item_name).toBe("Up2");
    expect(await Item.findOneAndUpdate({ id: "none", owner_id: "fau" }, { $set: { item_name: "x" } }, { new: true })).toBeNull();
  });

  it("aggregate: $match $group ($sum/$push/$first) $sort $addFields $unset", async () => {
    await Item.deleteMany({ owner_id: "agg" });
    await Item.create([mk({ owner_id: "agg", item_name: "a", kind: "a", variants: [{ price: 2 }] }), mk({ owner_id: "agg", item_name: "b", kind: "a" }), mk({ owner_id: "agg", item_name: "c", kind: "b" })]);
    const r = await Item.aggregate([{ $match: { owner_id: "agg" } }, { $group: { _id: "$kind", n: { $sum: 1 }, names: { $push: "$item_name" }, first: { $first: "$item_name" } } }, { $sort: { _id: 1 } }]);
    expect(r).toEqual([{ _id: "a", n: 2, names: ["a", "b"], first: "a" }, { _id: "b", n: 1, names: ["c"], first: "c" }]);
    const t = await Item.aggregate([{ $match: { owner_id: "agg" } }, { $addFields: { vc: { $size: "$variants" } } }, { $match: { vc: 1 } }, { $unset: ["variants"] }]);
    expect(t.length).toBe(1); expect(t[0].variants).toBeUndefined();
  });

  it("documents: new + save (insert then update), hooks, deleteMany, insertMany, distinct", async () => {
    await Item.deleteMany({ owner_id: "doc" });
    const d = new Item(mk({ owner_id: "doc" })); expect(d.isNew).toBe(true); await d.save(); expect(d.isNew).toBe(false);
    d.item_name = "Saved"; await d.save(); expect((await Item.findById(d._id).lean()).item_name).toBe("Saved");
    await Item.insertMany([mk({ owner_id: "doc", kind: "b" }), mk({ owner_id: "doc", kind: "b" })]);
    expect((await Item.distinct("kind", { owner_id: "doc" })).sort()).toEqual(["a", "b"]);
    expect((await Item.deleteMany({ owner_id: "doc" })).deletedCount).toBe(3);
  });

  it("ObjectId ids sort by creation time and compare as strings", async () => {
    const a = new mongoose.Types.ObjectId(); const b = new mongoose.Types.ObjectId();
    expect(a.toString() < b.toString()).toBe(true);
    const t = mongoose.Types.ObjectId.createFromTime(Math.floor(Date.now() / 1000) - 10);
    expect(t.toString() < a.toString()).toBe(true);
    const d = await Item.create(mk({ owner_id: "oid" }));
    expect(await Item.countDocuments({ owner_id: "oid", _id: { $gte: t } })).toBe(1);
    expect((await Item.findOne({ _id: String(d._id) }).lean()).owner_id).toBe("oid");
  });
});
