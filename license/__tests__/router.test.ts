import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import {
  createLicenseRuntime, createMemoryLicenseStore, createMemoryFileStore, createDesktopLicenseRouter, licenseGate,
  hashRecoveryCode, checkRecoveryCode,
} from "../index";
import { DAY, EXP, IAT, basePayload, makeToken, testKeys } from "./helpers";

const keys = testKeys();
const token = (over: object = {}) => makeToken({ ...basePayload, ...over }, keys.privateKey);
const PASSWORD = "correct-horse-battery";

async function setup(opts: { now?: number; token?: string | null; ownerExists?: boolean; createOwner?: any; recovery?: boolean } = {}) {
  const store = createMemoryLicenseStore();
  if (opts.token) await store.putToken(opts.token);
  const clock = { t: opts.now ?? IAT + 10 * DAY };
  const onFirstKey = vi.fn();
  const runtime = createLicenseRuntime({
    store, highWaterFile: createMemoryFileStore(), now: () => clock.t, publicKeys: keys.publicKeys, onFirstKey,
  });
  await runtime.start();
  const owners: Array<{ username: string; password: string; tenantId: string }> = [];
  const createOwner = opts.createOwner ?? vi.fn(async (o: any) => { owners.push(o); });
  const hasOwner = vi.fn(async () => owners.length > 0 || Boolean(opts.ownerExists));
  const requireOwner: express.RequestHandler = (req, res, next) =>
    req.header("x-test-owner") === "1" ? next() : void res.status(401).json({ message: "Sign in as the owner." });
  const recoveryState = { hash: null as string | null, password: null as string | null };
  const recovery = opts.recovery ? {
    getCodeHash: vi.fn(async () => recoveryState.hash),
    putCodeHash: vi.fn(async (h: string) => { recoveryState.hash = h; }),
    resetOwnerPassword: vi.fn(async (p: string) => { recoveryState.password = p; return "shop.owner"; }),
    verifyOwnerPassword: vi.fn(async (_req: any, p: string) => p === PASSWORD),
  } : undefined;
  const app = express();
  app.use(licenseGate(runtime));
  app.use(createDesktopLicenseRouter(runtime, { createOwner, hasOwner, requireOwner, recovery }));
  app.post("/api/orders", (_req, res) => res.json({ ok: true }));
  return { app, runtime, clock, onFirstKey, createOwner, hasOwner, owners, recovery, recoveryState };
}

const ownerBody = { username: "shop.owner", password: PASSWORD };

describe("GET /api/desktop/license", () => {
  it("reports 'no key' on a fresh install", async () => {
    const { app } = await setup({ token: null });
    const res = await request(app).get("/api/desktop/license");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ state: "invalid", reason: "missing", licensed: false, blocked: true });
  });

  it("reports plan, features, seats, days left and device usage, but never the key", async () => {
    const t = token({ bul: 2 });
    const { app } = await setup({ token: t });
    const res = await request(app).get("/api/desktop/license");
    expect(res.body).toMatchObject({
      state: "valid", plan: "premium", seats: 2, businessUnitLimit: 2, daysLeft: 355,
      tenant: { id: "tenant-1", name: "Juland Enterprises" }, devices: { used: 0, seats: 2 },
    });
    expect(Array.isArray(res.body.features)).toBe(true);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(t.split(".")[1]);
    expect(text).not.toContain(t.split(".")[2]);
    expect(res.body.token).toBeUndefined();
  });
});

describe("POST /api/desktop/license", () => {
  it("first run: accepts a JSON { key } body and creates the tenant from the key", async () => {
    const { app, onFirstKey } = await setup({ token: null });
    const res = await request(app).post("/api/desktop/license").send({ key: token() });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, firstRun: true, replaced: false, status: { state: "valid" } });
    expect(onFirstKey).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "tenant-1", name: "Juland Enterprises" }));
    expect(JSON.stringify(res.body)).not.toContain(token().split(".")[2]);
  });

  it("accepts the text of a .lic file, as JSON or as text/plain", async () => {
    const a = await setup({ token: null });
    expect((await request(a.app).post("/api/desktop/license").send({ key: `# Posibli key\r\n${token()}\r\n` })).status).toBe(200);
    const b = await setup({ token: null });
    const res = await request(b.app).post("/api/desktop/license").set("Content-Type", "text/plain").send(`${token()}\n`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("works while the license is invalid, not yet valid... and read-only (the gate lets key entry through)", async () => {
    const { app } = await setup({ token: token(), now: EXP + 30 * DAY });
    const renewed = token({ iat: EXP + 20 * DAY, exp: EXP + 380 * DAY });
    const res = await request(app).post("/api/desktop/license").send({ key: renewed });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, replaced: true, status: { state: "valid", readOnly: false } });
    expect((await request(app).post("/api/orders")).status).toBe(200);
  });

  it("refuses a key for a different store with 409 and a clear message", async () => {
    const { app } = await setup({ token: token() });
    const res = await request(app).post("/api/desktop/license").send({ key: token({ tid: "tenant-2" }) });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ ok: false, code: "WRONG_TENANT" });
    expect(res.body.message).toMatch(/different store/i);
  });

  it("refuses an older key with 409", async () => {
    const { app } = await setup({ token: token({ iat: IAT + DAY }) });
    const res = await request(app).post("/api/desktop/license").send({ key: token() });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("OLDER_KEY");
  });

  it("refuses junk and a missing key with 400", async () => {
    const { app } = await setup({ token: null });
    for (const body of [{ key: "hello" }, {}, { key: 5 }, { key: "" }]) {
      const res = await request(app).post("/api/desktop/license").send(body);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ ok: false, code: "MALFORMED" });
    }
    expect((await request(app).get("/api/desktop/license")).body.reason).toBe("missing");
  });

  it("refuses forged and expired keys with 400", async () => {
    const { app } = await setup({ token: null });
    const forged = await request(app).post("/api/desktop/license").send({ key: makeToken(basePayload, testKeys().privateKey) });
    expect(forged.status).toBe(400);
    expect(forged.body.code).toBe("BAD_SIGNATURE");
    const expired = await request(app).post("/api/desktop/license").send({ key: token({ exp: IAT + DAY, grace: 0 }) });
    expect(expired.status).toBe(400);
    expect(expired.body.code).toBe("KEY_EXPIRED");
  });

  it("rejects oversized bodies", async () => {
    const { app } = await setup({ token: null });
    const res = await request(app).post("/api/desktop/license").send({ key: "x".repeat(200_000) });
    expect(res.status).toBe(413);
  });

  it("returns 500 TENANT_SETUP_FAILED when tenant creation fails", async () => {
    const store = createMemoryLicenseStore();
    const runtime = createLicenseRuntime({
      store, now: () => IAT + DAY, publicKeys: keys.publicKeys, onFirstKey: async () => { throw new Error("db"); },
    });
    await runtime.start();
    const app = express();
    app.use(createDesktopLicenseRouter(runtime, { createOwner: async () => {}, hasOwner: async () => false, requireOwner: (_q, _r, n) => n() }));
    const res = await request(app).post("/api/desktop/license").send({ key: token() });
    expect(res.status).toBe(500);
    expect(res.body.code).toBe("TENANT_SETUP_FAILED");
  });
});

describe("/api/desktop/setup", () => {
  it("GET: needs a key on a fresh install", async () => {
    const { app } = await setup({ token: null });
    expect((await request(app).get("/api/desktop/setup")).body).toMatchObject({ needsKey: true, needsSetup: false, ownerExists: false, tenant: null });
  });

  it("GET: needs owner setup once licensed, then not", async () => {
    const { app } = await setup({ token: token() });
    expect((await request(app).get("/api/desktop/setup")).body).toMatchObject({
      needsKey: false, needsSetup: true, ownerExists: false, tenant: { id: "tenant-1", name: "Juland Enterprises" },
    });
    expect((await request(app).post("/api/desktop/setup").send(ownerBody)).status).toBe(201);
    expect((await request(app).get("/api/desktop/setup")).body).toMatchObject({ needsSetup: false, ownerExists: true });
  });

  it("POST: creates the owner for the key's tenant, once, and never echoes the password", async () => {
    const { app, createOwner } = await setup({ token: token() });
    const res = await request(app).post("/api/desktop/setup").send(ownerBody);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ok: true });
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    expect(createOwner).toHaveBeenCalledWith({ username: "shop.owner", password: PASSWORD, tenantId: "tenant-1" });

    const again = await request(app).post("/api/desktop/setup").send({ username: "intruder", password: "another-password" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("SETUP_DONE");
    expect(createOwner).toHaveBeenCalledTimes(1);
  });

  it("POST: refused when an owner already exists (e.g. after a restart)", async () => {
    const { app, createOwner } = await setup({ token: token(), ownerExists: true });
    const res = await request(app).post("/api/desktop/setup").send(ownerBody);
    expect(res.status).toBe(409);
    expect(createOwner).not.toHaveBeenCalled();
  });

  it("POST: concurrent requests create exactly one owner", async () => {
    const { app, createOwner } = await setup({
      token: token(),
      createOwner: vi.fn(() => new Promise<void>((r) => setTimeout(r, 30))),
    });
    const results = await Promise.all(Array.from({ length: 5 }, () => request(app).post("/api/desktop/setup").send(ownerBody)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(createOwner).toHaveBeenCalledTimes(1);
  });

  it("POST: requires a license", async () => {
    const { app, createOwner } = await setup({ token: null });
    const res = await request(app).post("/api/desktop/setup").send(ownerBody);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("LICENSE_REQUIRED");
    expect(createOwner).not.toHaveBeenCalled();
  });

  it("POST: refused when the license is expired (by the gate or by the router itself)", async () => {
    const { app, createOwner } = await setup({ token: token(), now: EXP + 30 * DAY });
    expect((await request(app).post("/api/desktop/setup").send(ownerBody)).status).toBe(403);
    // Router mounted without the gate still refuses.
    const store = createMemoryLicenseStore();
    await store.putToken(token());
    const runtime = createLicenseRuntime({ store, now: () => EXP + 30 * DAY, publicKeys: keys.publicKeys });
    await runtime.start();
    const bare = express();
    bare.use(createDesktopLicenseRouter(runtime, { createOwner, hasOwner: async () => false, requireOwner: (_q, _r, n) => n() }));
    const res = await request(bare).post("/api/desktop/setup").send(ownerBody);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("LICENSE_EXPIRED");
    expect(createOwner).not.toHaveBeenCalled();
  });

  it.each([
    [{ username: "", password: PASSWORD }],
    [{ username: "ab", password: PASSWORD }],
    [{ username: "has space", password: PASSWORD }],
    [{ username: "u".repeat(65), password: PASSWORD }],
    [{ username: "shop.owner", password: "short" }],
    [{ username: "shop.owner", password: "p".repeat(129) }],
    [{ username: 5, password: PASSWORD }],
    [{ username: "shop.owner" }],
    [{}],
  ])("POST: rejects invalid input %j with 400 and creates nothing", async (body) => {
    const { app, createOwner } = await setup({ token: token() });
    const res = await request(app).post("/api/desktop/setup").send(body as object);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_INPUT");
    expect(createOwner).not.toHaveBeenCalled();
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
  });

  it("POST: a failed creation reports 500 without details and can be retried", async () => {
    const createOwner = vi.fn().mockRejectedValueOnce(new Error("secret db detail")).mockResolvedValue(undefined);
    const { app } = await setup({ token: token(), createOwner });
    const fail = await request(app).post("/api/desktop/setup").send(ownerBody);
    expect(fail.status).toBe(500);
    expect(fail.body.code).toBe("SETUP_FAILED");
    expect(JSON.stringify(fail.body)).not.toContain("secret db detail");
    expect((await request(app).post("/api/desktop/setup").send(ownerBody)).status).toBe(201);
  });

  it("POST: trims the username", async () => {
    const { app, createOwner } = await setup({ token: token() });
    await request(app).post("/api/desktop/setup").send({ username: "  owner1  ", password: PASSWORD });
    expect(createOwner).toHaveBeenCalledWith(expect.objectContaining({ username: "owner1" }));
  });
});

describe("/api/desktop/devices", () => {
  const owner = { "x-test-owner": "1" };

  it("GET needs the injected owner check", async () => {
    const { app } = await setup({ token: token() });
    expect((await request(app).get("/api/desktop/devices")).status).toBe(401);
    const res = await request(app).get("/api/desktop/devices").set(owner);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ seats: 2, used: 0, devices: [] });
  });

  it("POST registers a device without sign-in, and re-registering is free", async () => {
    const { app } = await setup({ token: token() });
    const first = await request(app).post("/api/desktop/devices").send({ deviceId: "dev-a", name: "Front counter" });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ ok: true, created: true, device: { id: "dev-a", name: "Front counter" }, seats: 2, used: 1 });
    const again = await request(app).post("/api/desktop/devices").send({ deviceId: "dev-a", name: "Front counter" });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ created: false, used: 1 });
  });

  it("refuses a device over the seat limit with 409 and a clear message; removal frees a seat", async () => {
    const { app } = await setup({ token: token() });
    await request(app).post("/api/desktop/devices").send({ deviceId: "dev-a", name: "A" });
    await request(app).post("/api/desktop/devices").send({ deviceId: "dev-b", name: "B" });
    const over = await request(app).post("/api/desktop/devices").send({ deviceId: "dev-c", name: "C" });
    expect(over.status).toBe(409);
    expect(over.body).toMatchObject({ ok: false, code: "SEAT_LIMIT" });
    expect(over.body.message).toMatch(/2 device seats/);

    expect((await request(app).delete("/api/desktop/devices/dev-a")).status).toBe(401);
    const del = await request(app).delete("/api/desktop/devices/dev-a").set(owner);
    expect(del.status).toBe(200);
    expect(del.body).toMatchObject({ ok: true, used: 1 });

    expect((await request(app).post("/api/desktop/devices").send({ deviceId: "dev-c", name: "C" })).status).toBe(201);
    const list = await request(app).get("/api/desktop/devices").set(owner);
    expect(list.body.devices.map((d: any) => d.id)).toEqual(["dev-b", "dev-c"]);
  });

  it("DELETE of an unknown device is 404", async () => {
    const { app } = await setup({ token: token() });
    expect((await request(app).delete("/api/desktop/devices/ghost").set(owner)).status).toBe(404);
  });

  it("POST validates input with 400", async () => {
    const { app } = await setup({ token: token() });
    for (const body of [{}, { deviceId: "a b", name: "x" }, { deviceId: "ok", name: "" }, { deviceId: 4, name: "x" }]) {
      const res = await request(app).post("/api/desktop/devices").send(body);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_DEVICE");
    }
  });

  it("registration and removal still work in read-only mode", async () => {
    const { app } = await setup({ token: token(), now: EXP + 30 * DAY });
    expect((await request(app).post("/api/desktop/devices").send({ deviceId: "dev-a", name: "A" })).status).toBe(201);
    expect((await request(app).delete("/api/desktop/devices/dev-a").set(owner)).status).toBe(200);
  });

  it("is refused entirely when the license is invalid", async () => {
    const { app } = await setup({ token: null });
    expect((await request(app).post("/api/desktop/devices").send({ deviceId: "dev-a", name: "A" })).status).toBe(403);
  });
});

describe("router has no shared global state", () => {
  it("two apps keep separate runtimes", async () => {
    const a = await setup({ token: token() });
    const b = await setup({ token: null });
    expect((await request(a.app).get("/api/desktop/license")).body.state).toBe("valid");
    expect((await request(b.app).get("/api/desktop/license")).body.state).toBe("invalid");
  });
});

describe("owner password recovery", () => {
  const NEW_PASSWORD = "brand-new-password";

  async function withOwner(over: { now?: number } = {}) {
    const ctx = await setup({ token: token(), recovery: true, ...over });
    const res = await request(ctx.app).post("/api/desktop/setup").send(ownerBody);
    return { ...ctx, setupRes: res, code: res.body.recoveryCode as string };
  }

  it("setup returns a recovery code once and stores only its hash", async () => {
    const { setupRes, code, recoveryState } = await withOwner();
    expect(setupRes.status).toBe(201);
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){4}$/);
    expect(recoveryState.hash).toBe(hashRecoveryCode(code));
    expect(recoveryState.hash).not.toContain(code.replace(/-/g, ""));
  });

  it("setup without recovery deps returns no code and the routes answer 404", async () => {
    const { app } = await setup({ token: token() });
    const res = await request(app).post("/api/desktop/setup").send(ownerBody);
    expect(res.body.recoveryCode).toBeUndefined();
    expect((await request(app).get("/api/desktop/recover")).status).toBe(404);
  });

  it("GET reports whether recovery is possible", async () => {
    const { app } = await setup({ token: token(), recovery: true });
    expect((await request(app).get("/api/desktop/recover")).body).toEqual({ available: false });
    await request(app).post("/api/desktop/setup").send(ownerBody);
    expect((await request(app).get("/api/desktop/recover")).body).toEqual({ available: true });
  });

  it("a right code (any case, spaces, look-alikes) resets the password and replaces the code", async () => {
    const { app, code, recoveryState } = await withOwner();
    const typed = ` ${code.toLowerCase().replace(/-/g, " ").replace(/0/g, "o").replace(/1/g, "l")} `;
    const res = await request(app).post("/api/desktop/recover").send({ code: typed, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, username: "shop.owner" });
    expect(recoveryState.password).toBe(NEW_PASSWORD);
    expect(res.body.recoveryCode).not.toBe(code);
    expect(recoveryState.hash).toBe(hashRecoveryCode(res.body.recoveryCode));
    // The used code no longer works.
    const again = await request(app).post("/api/desktop/recover").send({ code, password: NEW_PASSWORD });
    expect(again.status).toBe(401);
    expect(again.body.code).toBe("WRONG_CODE");
  });

  it("a wrong code changes nothing", async () => {
    const { app, recovery } = await withOwner();
    const res = await request(app).post("/api/desktop/recover").send({ code: "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA", password: NEW_PASSWORD });
    expect(res.status).toBe(401);
    expect(recovery!.resetOwnerPassword).not.toHaveBeenCalled();
  });

  it("validates input", async () => {
    const { app, code } = await withOwner();
    expect((await request(app).post("/api/desktop/recover").send({ code, password: "short" })).status).toBe(400);
    expect((await request(app).post("/api/desktop/recover").send({ password: NEW_PASSWORD })).status).toBe(400);
  });

  it("throttles wrong codes, then refuses even the right one for a while", async () => {
    const { app, code } = await withOwner();
    for (let i = 0; i < 10; i++) {
      await request(app).post("/api/desktop/recover").send({ code: "WRONG", password: NEW_PASSWORD });
    }
    const res = await request(app).post("/api/desktop/recover").send({ code, password: NEW_PASSWORD });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("TOO_MANY_ATTEMPTS");
  });

  it("still works when the license has expired (read-only)", async () => {
    const ctx = await setup({ token: token(), recovery: true });
    const code = (await request(ctx.app).post("/api/desktop/setup").send(ownerBody)).body.recoveryCode;
    ctx.clock.t = EXP + 30 * DAY;
    const res = await request(ctx.app).post("/api/desktop/recover").send({ code, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
  });

  it("the owner can make a new code with their password; the old one stops working", async () => {
    const { app, code, recoveryState } = await withOwner();
    expect((await request(app).post("/api/desktop/recovery-code").send({ password: PASSWORD })).status).toBe(401);
    const wrong = await request(app).post("/api/desktop/recovery-code").set("x-test-owner", "1").send({ password: "nope-nope" });
    expect(wrong.status).toBe(401);
    expect(wrong.body.code).toBe("WRONG_PASSWORD");
    const res = await request(app).post("/api/desktop/recovery-code").set("x-test-owner", "1").send({ password: PASSWORD });
    expect(res.status).toBe(200);
    expect(recoveryState.hash).toBe(hashRecoveryCode(res.body.recoveryCode));
    expect(checkRecoveryCode(code, recoveryState.hash!)).toBe(false);
  });
});
