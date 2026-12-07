import { describe, it, expect, beforeEach, vi } from "vitest";
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createLicenseRuntime, createMemoryLicenseStore, createMemoryFileStore, createJsonFileStore,
  extractLicenseToken, type LicenseRuntime,
} from "../index";
import { DAY, EXP, IAT, basePayload, makeToken, testKeys } from "./helpers";

const keys = testKeys();
const token = (over: object = {}) => makeToken({ ...basePayload, ...over }, keys.privateKey);

async function boot(opts: {
  token?: string | null; now?: number; store?: ReturnType<typeof createMemoryLicenseStore>;
  file?: ReturnType<typeof createMemoryFileStore>; onFirstKey?: any;
} = {}) {
  const store = opts.store ?? createMemoryLicenseStore();
  if (opts.token) await store.putToken(opts.token);
  const file = opts.file ?? createMemoryFileStore();
  const clock = { t: opts.now ?? IAT + 10 * DAY };
  const onFirstKey = opts.onFirstKey ?? vi.fn();
  const runtime = createLicenseRuntime({
    store, highWaterFile: file, now: () => clock.t, publicKeys: keys.publicKeys, onFirstKey,
  });
  await runtime.start();
  return { runtime, store, file, clock, onFirstKey };
}

describe("startup states", () => {
  it("is valid well before expiry, with plan/features/seats/limit computed from the token", async () => {
    const { runtime } = await boot({ token: token({ bul: 3 }) });
    const s = runtime.status();
    expect(s).toMatchObject({
      state: "valid", licensed: true, readOnly: false, blocked: false,
      plan: "premium", seats: 2, businessUnitLimit: 3, daysLeft: 355,
      tenant: { id: "tenant-1", name: "Juland Enterprises" },
    });
    expect(s.features).toContain("job_orders");
    expect(runtime.hasFeature("job_orders")).toBe(true);
    expect(runtime.hasFeature("definitely_not_a_feature")).toBe(false);
  });

  it("applies fo.disabled over the plan", async () => {
    const full = await boot({ token: token({ plan: "enterprise", fo: { enabled: [], disabled: [] } }) });
    const feature = full.runtime.status().features.find((f) => f !== "pos") ?? "";
    expect(feature).not.toBe("");
    const cut = await boot({ token: token({ plan: "enterprise", fo: { enabled: [], disabled: [feature] } }) });
    expect(cut.runtime.hasFeature(feature)).toBe(false);
    expect(full.runtime.hasFeature(feature)).toBe(true);
  });

  it("switches to expiring exactly 14 days before expiry", async () => {
    expect((await boot({ token: token(), now: EXP - 14 * DAY - 1 })).runtime.status().state).toBe("valid");
    const s = (await boot({ token: token(), now: EXP - 14 * DAY })).runtime.status();
    expect(s).toMatchObject({ state: "expiring", daysLeft: 14, readOnly: false });
    expect((await boot({ token: token(), now: EXP - 1 })).runtime.status()).toMatchObject({ state: "expiring", daysLeft: 1 });
  });

  it("is grace at the exact expiry second and expired exactly after the grace days", async () => {
    expect((await boot({ token: token(), now: EXP })).runtime.status())
      .toMatchObject({ state: "grace", readOnly: false, graceDaysLeft: 7, daysLeft: 0 });
    expect((await boot({ token: token(), now: EXP + 7 * DAY - 1 })).runtime.status()).toMatchObject({ state: "grace", graceDaysLeft: 1 });
    expect((await boot({ token: token(), now: EXP + 7 * DAY })).runtime.status())
      .toMatchObject({ state: "expired", readOnly: true, blocked: false });
  });

  it("expires at the expiry second with no grace days", async () => {
    expect((await boot({ token: token({ grace: 0 }), now: EXP })).runtime.status().state).toBe("expired");
    expect((await boot({ token: token({ grace: 0 }), now: EXP - 1 })).runtime.status().state).toBe("expiring");
  });

  it("is not_yet_valid only beyond one day before issue, and refuses to run", async () => {
    const early = (await boot({ token: token(), now: IAT - DAY - 1 })).runtime.status();
    expect(early).toMatchObject({ state: "not_yet_valid", blocked: true, readOnly: false });
    expect(early.message).toMatch(/clock/i);
    expect((await boot({ token: token(), now: IAT - DAY })).runtime.status().state).toBe("valid");
  });

  it("is invalid with reason 'missing' when no key is stored", async () => {
    const s = (await boot({ token: null })).runtime.status();
    expect(s).toMatchObject({ state: "invalid", reason: "missing", licensed: false, blocked: true, features: [], plan: null });
  });

  it.each([
    ["malformed", "not-a-key"],
    ["bad_signature", makeToken({ ...basePayload, seats: 99 }, testKeys().privateKey)],
    ["unknown_key", makeToken({ ...basePayload, kid: "zz" }, keys.privateKey)],
    ["unsupported_version", makeToken(basePayload, keys.privateKey, "POSIBLI3")],
    ["invalid_payload", makeToken({ ...basePayload, seats: 0 }, keys.privateKey)],
  ])("is invalid for a stored key that fails verification (%s)", async (reason, bad) => {
    const s = (await boot({ token: bad })).runtime.status();
    expect(s).toMatchObject({ state: "invalid", reason, licensed: false, blocked: true, seats: 0 });
    expect(s.message.length).toBeGreaterThan(10);
  });

  it("does not leak the token in the status or in log output", async () => {
    const t = token();
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const { runtime } = await boot({ token: t });
    await runtime.enterKey(t);
    expect(JSON.stringify(runtime.status())).not.toContain(t.split(".")[2]);
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(t.split(".")[1]);
    spies.forEach((s) => s.mockRestore());
  });

  it("re-evaluates over time without a restart (valid -> expiring -> grace -> expired)", async () => {
    const { runtime, clock } = await boot({ token: token(), now: EXP - 20 * DAY });
    expect(runtime.status().state).toBe("valid");
    clock.t = EXP - 5 * DAY;
    expect(runtime.status().state).toBe("expiring");
    clock.t = EXP + DAY;
    expect(runtime.status().state).toBe("grace");
    clock.t = EXP + 8 * DAY;
    expect(runtime.status().state).toBe("expired");
  });

  it("keeps entitlements in memory: editing the store afterwards does not change them", async () => {
    const { runtime, store } = await boot({ token: token() });
    await store.putToken("garbage");
    expect(runtime.status()).toMatchObject({ state: "valid", plan: "premium", seats: 2 });
  });
});

describe("clock high-water mark", () => {
  it("is written to both locations at startup", async () => {
    const { store, file } = await boot({ token: token(), now: IAT + 5 });
    expect(await store.getHighWater()).toBe(IAT + 5);
    expect(JSON.parse((await file.read())!)).toMatchObject({ highWater: IAT + 5 });
  });

  it("a clock moved back after expiry never revives the license (store location)", async () => {
    const store = createMemoryLicenseStore();
    await store.putToken(token());
    await store.putHighWater(EXP + 30 * DAY);
    const { runtime } = await boot({ store, now: IAT + DAY });
    expect(runtime.status().state).toBe("expired");
  });

  it("a clock moved back is also caught by the second location when the store value is gone", async () => {
    const file = createMemoryFileStore();
    await file.write(JSON.stringify({ v: 1, highWater: EXP + 30 * DAY }));
    const { runtime, store } = await boot({ token: token(), file, now: IAT + DAY });
    expect(runtime.status().state).toBe("expired");
    expect(await store.getHighWater()).toBe(EXP + 30 * DAY);
  });

  it("the larger of the two locations wins and the smaller one is repaired", async () => {
    const store = createMemoryLicenseStore();
    await store.putHighWater(IAT + 100);
    const file = createMemoryFileStore();
    await file.write(JSON.stringify({ v: 1, highWater: IAT + 900 }));
    const { runtime } = await boot({ store, file, token: token(), now: IAT });
    expect(runtime.currentTime()).toBe(IAT + 900);
    expect(await store.getHighWater()).toBe(IAT + 900);
  });

  it("deleting the second location file does not let the clock go back", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "posibli-lic-"));
    try {
      const file = createJsonFileStore(path.join(dir, "clock.json"));
      const store = createMemoryLicenseStore();
      const first = await boot({ store, file, token: token(), now: EXP + 30 * DAY });
      expect(first.runtime.status().state).toBe("expired");
      rmSync(path.join(dir, "clock.json"));
      const second = await boot({ store, file, now: IAT + DAY });
      expect(second.runtime.status().state).toBe("expired");
      expect(existsSync(path.join(dir, "clock.json"))).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("ignores garbage in either location", async () => {
    const file = createMemoryFileStore();
    await file.write("{not json");
    const store = createMemoryLicenseStore();
    await store.putHighWater(Number.NaN);
    const { runtime } = await boot({ store, file, token: token(), now: IAT + DAY });
    expect(runtime.status().state).toBe("valid");
    await file.write(JSON.stringify({ highWater: "soon" }));
    expect((await boot({ store, file, token: token(), now: IAT + DAY })).runtime.status().state).toBe("valid");
  });

  it("advances while running and never moves backward when the clock is set back mid-run", async () => {
    const { runtime, clock, store } = await boot({ token: token(), now: IAT + 100 });
    clock.t = IAT + 5000;
    runtime.status();
    clock.t = IAT + 10;
    expect(runtime.currentTime()).toBe(IAT + 5000);
    await runtime.flush();
    expect(await store.getHighWater()).toBe(IAT + 5000);
  });

  it("moving the clock back mid-run past expiry does not undo expiry", async () => {
    const { runtime, clock } = await boot({ token: token(), now: EXP + 8 * DAY });
    expect(runtime.status().state).toBe("expired");
    clock.t = IAT + DAY;
    expect(runtime.status().state).toBe("expired");
  });

  it("restart after a rollback stays expired using what the previous run persisted", async () => {
    const store = createMemoryLicenseStore();
    const file = createMemoryFileStore();
    const a = await boot({ store, file, token: token(), now: EXP + 8 * DAY });
    await a.runtime.flush();
    const b = await boot({ store, file, now: IAT + DAY });
    expect(b.runtime.status().state).toBe("expired");
  });
});

describe("JSON file store", () => {
  it("round-trips, returns null when missing, and creates the folder", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "posibli-lic-"));
    try {
      const f = createJsonFileStore(path.join(dir, "nested", "hw.json"));
      expect(await f.read()).toBeNull();
      await f.write('{"a":1}');
      expect(await f.read()).toBe('{"a":1}');
      expect(readFileSync(path.join(dir, "nested", "hw.json"), "utf8")).toBe('{"a":1}');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("extractLicenseToken", () => {
  const t = token();
  it("accepts a bare key, a padded key and .lic file text with comments or wrapping", () => {
    expect(extractLicenseToken(t)).toBe(t);
    expect(extractLicenseToken(`  \r\n${t}\r\n`)).toBe(t);
    expect(extractLicenseToken(`# Posibli product key\n${t}\n`)).toBe(t);
    const wrapped = t.replace(/(.{60})/g, "$1\n");
    expect(extractLicenseToken(wrapped)).toBe(t);
  });
  it("returns null when there is no key", () => {
    for (const x of ["", "hello", "POSIBLI1.only", 5, null, undefined, "x".repeat(50_000)]) {
      expect(extractLicenseToken(x as never)).toBeNull();
    }
  });
});

describe("key entry and renewal", () => {
  it("first run: accepts a pasted key, calls onFirstKey with tid and name, stores the key", async () => {
    const { runtime, store, onFirstKey } = await boot({ token: null });
    const res = await runtime.enterKey(token());
    expect(res).toMatchObject({ ok: true, firstRun: true, replaced: false });
    expect(onFirstKey).toHaveBeenCalledTimes(1);
    expect(onFirstKey.mock.calls[0][0]).toMatchObject({ tenantId: "tenant-1", name: "Juland Enterprises" });
    expect(await store.getToken()).toBe(token());
    expect(await store.getTenantId()).toBe("tenant-1");
    expect(runtime.status()).toMatchObject({ state: "valid", licensed: true, seats: 2 });
  });

  it("accepts .lic file text", async () => {
    const { runtime } = await boot({ token: null });
    expect((await runtime.enterKey(`# key\r\n${token()}\r\n`)).ok).toBe(true);
  });

  it("does not store the token when first-run tenant creation fails", async () => {
    const onFirstKey = vi.fn().mockRejectedValue(new Error("db down"));
    const { runtime, store } = await boot({ token: null, onFirstKey });
    const res = await runtime.enterKey(token());
    expect(res).toMatchObject({ ok: false, code: "TENANT_SETUP_FAILED" });
    expect(await store.getToken()).toBeNull();
    expect(runtime.status().state).toBe("invalid");
  });

  it("refuses junk with a clear message and changes nothing", async () => {
    const { runtime, store } = await boot({ token: token() });
    const res = await runtime.enterKey("hello");
    expect(res).toMatchObject({ ok: false, code: "MALFORMED" });
    expect((res as any).message).toMatch(/product key/i);
    expect(await runtime.enterKey(undefined as never)).toMatchObject({ ok: false, code: "MALFORMED" });
    expect(await store.getToken()).toBe(token());
  });

  it("maps every verify failure to a distinct code", async () => {
    const { runtime } = await boot({ token: null });
    const cases: Array<[string, string]> = [
      [makeToken({ ...basePayload, seats: 99 }, testKeys().privateKey), "BAD_SIGNATURE"],
      [makeToken({ ...basePayload, kid: "zz" }, keys.privateKey), "UNKNOWN_KEY"],
      [makeToken(basePayload, keys.privateKey, "POSIBLI3"), "UNSUPPORTED_VERSION"],
      [makeToken({ ...basePayload, seats: 0 }, keys.privateKey), "INVALID_PAYLOAD"],
      ["nothing here", "MALFORMED"],
    ];
    for (const [t, code] of cases) expect(await runtime.enterKey(t)).toMatchObject({ ok: false, code });
  });

  it("renewal: a newer key for the same tid replaces the stored one", async () => {
    const { runtime, store, onFirstKey } = await boot({ token: token(), now: EXP + 20 * DAY });
    expect(runtime.status().state).toBe("expired");
    const renewed = token({ lid: "PSBL-AAAA-BBBB", iat: EXP + 10 * DAY, exp: EXP + 375 * DAY, seats: 5, plan: "enterprise" });
    const res = await runtime.enterKey(renewed);
    expect(res).toMatchObject({ ok: true, firstRun: false, replaced: true });
    expect(onFirstKey).not.toHaveBeenCalled();
    expect(await store.getToken()).toBe(renewed);
    expect(runtime.status()).toMatchObject({ state: "valid", seats: 5, plan: "enterprise", readOnly: false });
  });

  it("re-entering the identical key is accepted (idempotent)", async () => {
    const { runtime } = await boot({ token: token() });
    expect(await runtime.enterKey(token())).toMatchObject({ ok: true, firstRun: false });
  });

  it("refuses a key for a different tenant with a clear message", async () => {
    const { runtime, store } = await boot({ token: token() });
    const res = await runtime.enterKey(token({ tid: "tenant-2", name: "Other Shop" }));
    expect(res).toMatchObject({ ok: false, code: "WRONG_TENANT" });
    expect((res as any).message).toMatch(/different store/i);
    expect(await store.getToken()).toBe(token());
    expect(runtime.status().tenant?.id).toBe("tenant-1");
  });

  it("refuses a different tenant even when the stored key is damaged (tenant id is remembered)", async () => {
    const { runtime, store } = await boot({ token: null });
    await runtime.enterKey(token());
    await store.putToken("corrupted");
    const rt2 = createLicenseRuntime({ store, highWaterFile: createMemoryFileStore(), now: () => IAT + DAY, publicKeys: keys.publicKeys, onFirstKey: vi.fn() });
    await rt2.start();
    expect(rt2.status().state).toBe("invalid");
    expect(await rt2.enterKey(token({ tid: "tenant-2" }))).toMatchObject({ ok: false, code: "WRONG_TENANT" });
    expect(await rt2.enterKey(token())).toMatchObject({ ok: true });
    expect(rt2.status().state).toBe("valid");
  });

  it("refuses a key older than the stored one", async () => {
    const { runtime, store } = await boot({ token: token({ iat: IAT + DAY }) });
    const res = await runtime.enterKey(token({ iat: IAT }));
    expect(res).toMatchObject({ ok: false, code: "OLDER_KEY" });
    expect(await store.getToken()).toBe(token({ iat: IAT + DAY }));
  });

  it("refuses an already-expired or not-yet-valid key and keeps the current one", async () => {
    const { runtime, store } = await boot({ token: token(), now: IAT + 10 * DAY });
    const stored = await store.getToken();
    expect(await runtime.enterKey(token({ iat: IAT + DAY, exp: IAT + 2 * DAY, grace: 0 }))).toMatchObject({ ok: false, code: "KEY_EXPIRED" });
    expect(await runtime.enterKey(token({ iat: IAT + 100 * DAY, exp: IAT + 400 * DAY }))).toMatchObject({ ok: false, code: "KEY_NOT_YET_VALID" });
    expect(await store.getToken()).toBe(stored);
  });

  it("a key entered while the clock is behind does not rescue a license that is already expired by the high-water mark", async () => {
    const store = createMemoryLicenseStore();
    await store.putToken(token());
    await store.putHighWater(EXP + 30 * DAY);
    const { runtime } = await boot({ store, now: IAT + DAY });
    expect(runtime.status().state).toBe("expired");
    // Same key again: still expired by the mark, so it is refused as expired.
    expect(await runtime.enterKey(token())).toMatchObject({ ok: false, code: "KEY_EXPIRED" });
    expect(runtime.status().state).toBe("expired");
  });

  it("serialises concurrent first-run entries so onFirstKey runs once", async () => {
    const { runtime, onFirstKey } = await boot({ token: null });
    const [a, b] = await Promise.all([runtime.enterKey(token()), runtime.enterKey(token())]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(onFirstKey).toHaveBeenCalledTimes(1);
  });
});

describe("device seats", () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  let rt: LicenseRuntime;
  beforeEach(async () => { ctx = await boot({ token: token({ seats: 2 }) }); rt = ctx.runtime; });

  it("registers up to the seat limit and then refuses with a clear message", async () => {
    expect(await rt.devices.register("dev-a", "Front counter")).toMatchObject({ ok: true, created: true });
    expect(await rt.devices.register("dev-b", "Tablet")).toMatchObject({ ok: true, created: true });
    const third = await rt.devices.register("dev-c", "Phone");
    expect(third).toMatchObject({ ok: false, code: "SEAT_LIMIT" });
    expect((third as any).message).toMatch(/2 device seats/i);
    expect((await rt.devices.list()).map((d) => d.id)).toEqual(["dev-a", "dev-b"]);
  });

  it("re-registering a known device is free and updates name and last seen", async () => {
    await rt.devices.register("dev-a", "Old name");
    await rt.devices.register("dev-b", "Tablet");
    ctx.clock.t += 600;
    const again = await rt.devices.register("dev-a", "New name");
    expect(again).toMatchObject({ ok: true, created: false });
    const a = (await rt.devices.list()).find((d) => d.id === "dev-a")!;
    expect(a).toMatchObject({ name: "New name", lastSeenAt: ctx.clock.t });
    expect(a.registeredAt).toBeLessThan(a.lastSeenAt);
  });

  it("removal frees a seat", async () => {
    await rt.devices.register("dev-a", "A");
    await rt.devices.register("dev-b", "B");
    expect((await rt.devices.register("dev-c", "C")).ok).toBe(false);
    expect(await rt.devices.remove("dev-a")).toBe(true);
    expect(await rt.devices.register("dev-c", "C")).toMatchObject({ ok: true });
    expect((await rt.devices.list()).map((d) => d.id).sort()).toEqual(["dev-b", "dev-c"]);
  });

  it("removing an unknown device returns false", async () => {
    expect(await rt.devices.remove("nope")).toBe(false);
  });

  it("is race-safe: parallel registrations never exceed the seat count", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => rt.devices.register(`d${i}`, `Device ${i}`)));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(await rt.devices.list()).toHaveLength(2);
  });

  it("validates ids and names", async () => {
    expect(await rt.devices.register("", "x")).toMatchObject({ ok: false, code: "INVALID_DEVICE" });
    expect(await rt.devices.register("a b/c", "x")).toMatchObject({ ok: false, code: "INVALID_DEVICE" });
    expect(await rt.devices.register("ok-id", "   ")).toMatchObject({ ok: false, code: "INVALID_DEVICE" });
    expect(await rt.devices.register("x".repeat(129), "n")).toMatchObject({ ok: false, code: "INVALID_DEVICE" });
    expect(await rt.devices.register("ok-id", "n".repeat(65))).toMatchObject({ ok: false, code: "INVALID_DEVICE" });
  });

  it("still registers in the expired state (read-only does not stop devices)", async () => {
    const e = await boot({ token: token({ seats: 1 }), now: EXP + 30 * DAY });
    expect(e.runtime.status().state).toBe("expired");
    expect(await e.runtime.devices.register("dev-a", "A")).toMatchObject({ ok: true });
    expect(await e.runtime.devices.register("dev-b", "B")).toMatchObject({ ok: false, code: "SEAT_LIMIT" });
  });

  it("refuses registration when there is no usable license", async () => {
    const e = await boot({ token: null });
    expect(await e.runtime.devices.register("dev-a", "A")).toMatchObject({ ok: false, code: "LICENSE_REQUIRED" });
  });

  it("after renewal with fewer seats, existing devices stay but new ones are refused", async () => {
    const e = await boot({ token: token({ seats: 3 }) });
    await e.runtime.devices.register("a", "A");
    await e.runtime.devices.register("b", "B");
    await e.runtime.devices.register("c", "C");
    await e.runtime.enterKey(token({ seats: 1, iat: IAT + DAY }));
    expect(await e.runtime.devices.list()).toHaveLength(3);
    expect(e.runtime.status().seats).toBe(1);
    expect(await e.runtime.devices.register("a", "A again")).toMatchObject({ ok: true, created: false });
    expect(await e.runtime.devices.register("d", "D")).toMatchObject({ ok: false, code: "SEAT_LIMIT" });
    await e.runtime.devices.remove("b");
    await e.runtime.devices.remove("c");
    await e.runtime.devices.remove("a");
    expect(await e.runtime.devices.register("d", "D")).toMatchObject({ ok: true });
  });
});

describe("trial keys", () => {
  const trialToken = (over: object = {}) => token({ plan: "enterprise", fo: { enabled: [], disabled: [] }, trial: true, grace: 0, seats: 3, ...over });

  /** A runtime that records every onEntitlementsChange call. */
  async function bootTrial(now: number, tok = trialToken(), onEntitlementsChange: any = vi.fn()) {
    const store = createMemoryLicenseStore();
    await store.putToken(tok);
    const clock = { t: now };
    const runtime = createLicenseRuntime({
      store, highWaterFile: createMemoryFileStore(), now: () => clock.t, publicKeys: keys.publicKeys,
      onFirstKey: vi.fn(), onEntitlementsChange,
    });
    await runtime.start();
    return { runtime, clock, store, onEntitlementsChange };
  }

  it("counts down the trial days with the full plan, and never mentions grace", async () => {
    const { runtime } = await bootTrial(EXP - 60 * DAY);
    expect(runtime.status()).toMatchObject({
      state: "valid", trial: true, plan: "enterprise", keyPlan: "enterprise", daysLeft: 60, graceEndsAt: null, readOnly: false, seats: 3,
    });
    expect(runtime.status().message).toBe(
      "Your Enterprise trial ends in 60 days (" + new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(EXP * 1000))
      + "). After that the app keeps working on the Basic plan. Enter a product key to keep Enterprise features.",
    );
    const near = await bootTrial(EXP - DAY);
    expect(near.runtime.status()).toMatchObject({ state: "expiring", daysLeft: 1, plan: "enterprise" });
    expect(near.runtime.status().message).toMatch(/^Your Enterprise trial ends in 1 day \(/);
  });

  it("becomes Basic with no expiry and no read-only at the end of the trial, while running", async () => {
    const { runtime, clock, onEntitlementsChange } = await bootTrial(EXP - 1);
    const enterpriseFeatures = runtime.status().features;
    expect(onEntitlementsChange).toHaveBeenLastCalledWith({
      tenantId: "tenant-1", plan: "enterprise", featureOverrides: { enabled: [], disabled: [] }, businessUnitLimit: null,
    });

    clock.t = EXP;
    const s = runtime.status();
    expect(s).toMatchObject({ state: "trial_ended", trial: true, plan: "basic", keyPlan: "enterprise", readOnly: false, blocked: false, daysLeft: null, seats: 3 });
    expect(s.message).toMatch(/^Your Enterprise trial ended on .*The app now runs on the Basic plan, with no expiry\./);
    expect(s.features.length).toBeLessThan(enterpriseFeatures.length);
    const lost = enterpriseFeatures.find((f) => !s.features.includes(f))!;
    expect(runtime.hasFeature(lost)).toBe(false);
    await runtime.flush();
    expect(onEntitlementsChange).toHaveBeenLastCalledWith({
      tenantId: "tenant-1", plan: "basic", featureOverrides: { enabled: [], disabled: [] }, businessUnitLimit: null,
    });

    clock.t = EXP + 3 * 365 * DAY; // years later: still Basic, still not read-only
    expect(runtime.status()).toMatchObject({ state: "trial_ended", plan: "basic", readOnly: false });
    await runtime.flush();
    expect(onEntitlementsChange).toHaveBeenCalledTimes(2); // unchanged entitlements are not re-applied
  });

  it("a normal key still goes to grace and read-only at expiry", async () => {
    const { runtime } = await bootTrial(EXP + 30 * DAY, token());
    expect(runtime.status()).toMatchObject({ state: "expired", trial: false, readOnly: true, plan: "premium" });
  });

  it("accepts an ended trial key on a fresh install (Basic), and a paid key replaces a trial", async () => {
    const store = createMemoryLicenseStore();
    const clock = { t: EXP + DAY };
    const applied: string[] = [];
    const runtime = createLicenseRuntime({
      store, highWaterFile: createMemoryFileStore(), now: () => clock.t, publicKeys: keys.publicKeys,
      onFirstKey: vi.fn(), onEntitlementsChange: ({ plan }) => { applied.push(plan); },
    });
    await runtime.start();
    const r = await runtime.enterKey(trialToken());
    expect(r).toMatchObject({ ok: true, status: { state: "trial_ended", plan: "basic" } });
    expect(applied).toEqual(["basic"]);

    const paid = await runtime.enterKey(token({ iat: EXP, exp: EXP + 365 * DAY, plan: "enterprise" }));
    expect(paid).toMatchObject({ ok: true, status: { state: "valid", trial: false, plan: "enterprise" } });
    expect(applied).toEqual(["basic", "enterprise"]); // applied before enterKey answers
  });

  it("retries applying the plan after the app failed to", async () => {
    let fail = true;
    const errors: unknown[] = [];
    const onEntitlementsChange = vi.fn(() => { if (fail) throw new Error("db busy"); });
    const store = createMemoryLicenseStore();
    await store.putToken(trialToken());
    const runtime = createLicenseRuntime({
      store, highWaterFile: createMemoryFileStore(), now: () => EXP + DAY, publicKeys: keys.publicKeys,
      onEntitlementsChange, onError: (e) => errors.push(e),
    });
    await runtime.start();
    expect(errors).toHaveLength(1);
    fail = false;
    runtime.status();
    await runtime.flush();
    expect(onEntitlementsChange).toHaveBeenCalledTimes(2);
    runtime.status();
    await runtime.flush();
    expect(onEntitlementsChange).toHaveBeenCalledTimes(2);
  });

  it("reads the trial flag from a compact (POSIBLI2) key, the format the server issues", async () => {
    const { encodeCompactPayload, b64urlEncode } = await import("../../../posibli-integration/shared/license");
    const { sign } = await import("node:crypto");
    const payload = { ...basePayload, plan: "enterprise" as const, trial: true as const, grace: 0 };
    const part = b64urlEncode(encodeCompactPayload(payload));
    const compact = `POSIBLI2.${part}.${b64urlEncode(sign(null, Buffer.from(`POSIBLI2.${part}`, "utf8"), keys.privateKey))}`;
    const { runtime } = await bootTrial(EXP + DAY, compact);
    expect(runtime.status()).toMatchObject({ state: "trial_ended", trial: true, plan: "basic" });
  });
});
