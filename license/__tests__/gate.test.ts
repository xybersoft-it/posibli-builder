import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import {
  createLicenseRuntime, createMemoryLicenseStore, createMemoryFileStore, licenseGate,
  type LicenseGateOptions,
} from "../index";
import { DAY, EXP, IAT, basePayload, makeToken, testKeys } from "./helpers";

const keys = testKeys();
const token = (over: object = {}) => makeToken({ ...basePayload, ...over }, keys.privateKey);

async function appAt(opts: { now: number; token?: string | null; gate?: LicenseGateOptions }) {
  const store = createMemoryLicenseStore();
  if (opts.token !== null) await store.putToken(opts.token ?? token());
  const clock = { t: opts.now };
  const runtime = createLicenseRuntime({
    store, highWaterFile: createMemoryFileStore(), now: () => clock.t, publicKeys: keys.publicKeys,
  });
  await runtime.start();
  const app = express();
  app.use(licenseGate(runtime, opts.gate));
  // Every path answers 200 so the only way to see a non-200 is the gate.
  app.all(/.*/, (_req, res) => res.status(200).json({ reached: true }));
  return { app, runtime, clock };
}

const WRITES = ["post", "put", "patch", "delete"] as const;

describe.each([
  ["valid", IAT + 10 * DAY],
  ["expiring", EXP - 3 * DAY],
  ["grace", EXP + DAY],
])("licenseGate in %s", (_name, now) => {
  it("lets every request through, writes included", async () => {
    const { app } = await appAt({ now });
    for (const m of WRITES) expect((await request(app)[m]("/api/orders")).status).toBe(200);
    expect((await request(app).get("/api/orders")).status).toBe(200);
  });
});

describe("licenseGate in expired (read-only)", () => {
  it("allows safe methods", async () => {
    const { app } = await appAt({ now: EXP + 30 * DAY });
    expect((await request(app).get("/api/reports/sales")).status).toBe(200);
    expect((await request(app).head("/api/reports/sales")).status).toBe(200);
    expect((await request(app).options("/api/orders")).status).toBe(200);
  });

  it.each(WRITES)("rejects %s with 403 LICENSE_READ_ONLY and a plain message", async (method) => {
    const { app } = await appAt({ now: EXP + 30 * DAY });
    const res = await request(app)[method]("/api/orders");
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: "LICENSE_READ_ONLY", state: "expired" });
    expect(res.body.message).toMatch(/read-only/i);
  });

  it.each([
    ["post", "/api/auth/login"],
    ["post", "/api/auth/login/mfa"],
    ["post", "/api/auth/refresh"],
    ["post", "/api/auth/logout"],
    ["post", "/api/desktop/devices"],
    ["delete", "/api/desktop/devices/dev-1"],
    ["post", "/api/desktop/license"],
  ] as const)("allows %s %s (login, device and key-entry exceptions)", async (method, url) => {
    const { app } = await appAt({ now: EXP + 30 * DAY });
    expect((await request(app)[method](url)).status).toBe(200);
  });

  it("does not allow owner setup or lookalike paths", async () => {
    const { app } = await appAt({ now: EXP + 30 * DAY });
    for (const url of [
      "/api/desktop/setup", "/api/auth/loginx", "/api/auth/login/extra/deep", "/api/desktop/devicesx",
      "/api/auth/change-password", "/api/desktop/license/other", "/api/auth",
    ]) {
      expect(((await request(app).post(url)).status), url).toBe(403);
    }
  });

  it("cannot be bypassed with case, slashes or a query string", async () => {
    const { app } = await appAt({ now: EXP + 30 * DAY });
    for (const url of ["/API/orders", "/api//orders", "/api/orders/", "/Api/Orders?x=/api/auth/login", "//api/orders"]) {
      expect((await request(app).post(url)).status, url).toBe(403);
    }
    // ...and the exceptions still match when written differently.
    expect((await request(app).post("/API/auth/Login/")).status).toBe(200);
    expect((await request(app).post("/api//auth/login?next=/api/orders")).status).toBe(200);
  });

  it("does not gate things outside the API prefix (static screens)", async () => {
    const { app } = await appAt({ now: EXP + 30 * DAY });
    expect((await request(app).post("/kiosk/app.js")).status).toBe(200);
  });

  it("honours extra write exceptions (e.g. POST-based exports)", async () => {
    const { app } = await appAt({ now: EXP + 30 * DAY, gate: { writeExceptions: [/^\/api\/export\/[a-z-]+$/, "/api/backup"] } });
    expect((await request(app).post("/api/export/sales")).status).toBe(200);
    expect((await request(app).post("/api/backup")).status).toBe(200);
    expect((await request(app).post("/api/orders")).status).toBe(403);
  });

  it("lifts read-only as soon as a renewed key is accepted", async () => {
    const { app, runtime } = await appAt({ now: EXP + 30 * DAY });
    expect((await request(app).post("/api/orders")).status).toBe(403);
    const res = await runtime.enterKey(token({ iat: EXP + 20 * DAY, exp: EXP + 380 * DAY }));
    expect(res.ok).toBe(true);
    expect((await request(app).post("/api/orders")).status).toBe(200);
  });

  it("flips to read-only while running when the clock passes expiry", async () => {
    const { app, clock } = await appAt({ now: EXP + 6 * DAY });
    expect((await request(app).post("/api/orders")).status).toBe(200);
    clock.t = EXP + 7 * DAY;
    expect((await request(app).post("/api/orders")).status).toBe(403);
  });
});

describe.each([
  ["no key", { now: IAT + DAY, token: null }, "LICENSE_REQUIRED"],
  ["a damaged key", { now: IAT + DAY, token: "junk" }, "LICENSE_INVALID"],
  ["a forged key", { now: IAT + DAY, token: makeToken({ ...basePayload, seats: 9 }, testKeys().privateKey) }, "LICENSE_INVALID"],
  ["a key that is not yet valid", { now: IAT - 2 * DAY }, "LICENSE_NOT_YET_VALID"],
])("licenseGate with %s", (_name, setup, code) => {
  it("refuses every API request except key entry, status and health", async () => {
    const { app } = await appAt(setup);
    for (const m of ["get", "post", "put", "patch", "delete"] as const) {
      const res = await request(app)[m]("/api/orders");
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ code });
      expect(res.body.message.length).toBeGreaterThan(10);
    }
    expect((await request(app).post("/api/auth/login")).status).toBe(403);
    expect((await request(app).get("/api/desktop/devices")).status).toBe(403);
    expect((await request(app).get("/api/auth/me")).status).toBe(403);

    for (const [m, url] of [
      ["get", "/api/desktop/license"], ["post", "/api/desktop/license"],
      ["get", "/api/desktop/setup"], ["get", "/api/health"],
    ] as const) {
      expect((await request(app)[m](url)).status, `${m} ${url}`).toBe(200);
    }
  });

  it("still serves screens outside the API prefix", async () => {
    const { app } = await appAt(setup);
    expect((await request(app).get("/index.html")).status).toBe(200);
  });

  it("recovers once a valid key is entered", async () => {
    const { app, runtime } = await appAt({ ...setup, now: IAT + 10 * DAY });
    if (code === "LICENSE_NOT_YET_VALID") return; // a key would be refused too until the clock is fixed
    expect(await runtime.enterKey(token())).toMatchObject({ ok: true });
    expect((await request(app).get("/api/orders")).status).toBe(200);
  });
});

describe("licenseGate reason details", () => {
  it("reports the verify failure for a stored bad key", async () => {
    const { app } = await appAt({ now: IAT + DAY, token: "junk" });
    const res = await request(app).get("/api/orders");
    expect(res.body).toMatchObject({ state: "invalid", reason: "malformed" });
  });
});
