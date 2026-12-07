// End-to-end smoke test of dist-desktop/server.cjs against a fresh data folder:
// start -> health -> redirect to setup -> enter a product key -> owner setup -> sign in -> read APIs
// -> restart on the same data folder -> data and license survive.
//   node build/smoke.mjs            (needs `npm run desktop:build:app` first)
// The product key is minted locally with the signing key from .env (LICENSE_SIGNING_*); it is never printed.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = path.resolve(root, "..", "posibli-integration");
const port = Number(process.env.SMOKE_PORT ?? 5911);
const base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "posibli-smoke-"));
const results = [];
const step = async (name, fn) => {
  try { const detail = await fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}${detail ? "  — " + detail : ""}`); }
  catch (e) { results.push({ name, ok: false }); console.log(`FAIL  ${name}  — ${e.message}`); throw e; }
};

function env() {
  const out = {};
  for (const l of fs.readFileSync(path.join(app, ".env"), "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) out[m[1]] = m[2].replace(/^"|"$/g, ""); }
  return out;
}
const b64u = (b) => Buffer.from(b).toString("base64url");
function mintKey(tid, name, days = 365) {
  const e = env(); const pk = crypto.createPrivateKey({ key: Buffer.from(e.LICENSE_SIGNING_PRIVATE_KEY.trim(), "base64"), format: "der", type: "pkcs8" });
  const now = Math.floor(Date.now() / 1000);
  const payload = { v: 1, kid: e.LICENSE_SIGNING_KEY_ID, lid: "PSBL-SM0K-3T35", tid, name, plan: "enterprise", fo: { enabled: [], disabled: [] }, bul: null, seats: 5, iat: now, exp: now + days * 86400, grace: 7 };
  const part = b64u(JSON.stringify(payload)); const sig = crypto.sign(null, Buffer.from(`POSIBLI1.${part}`), pk);
  return `POSIBLI1.${part}.${b64u(sig)}`;
}

let child;
async function start() {
  child = spawn(process.execPath, [path.join(root, "dist-desktop", "server.cjs")], {
    cwd: os.tmpdir(), // not the repo: no .env must leak in
    env: { ...process.env, DESKTOP_DATA_DIR: dataDir, PORT: String(port), DESKTOP_PUBLIC_DIR: path.join(root, "dist-desktop", "public") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => process.env.SMOKE_VERBOSE && process.stdout.write(d));
  child.stderr.on("data", (d) => process.env.SMOKE_VERBOSE && process.stderr.write(d));
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not become healthy in 60s");
}
const stop = () => new Promise((r) => { if (!child || child.exitCode !== null) return r(); child.once("exit", r); child.kill(); setTimeout(r, 5000); });
const j = async (method, url, body, token) => {
  const r = await fetch(base + url, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data, res: r };
};

try {
  const tid = "smoke-" + crypto.randomBytes(4).toString("hex");
  await step("server starts and reports healthy", async () => { await start(); });
  await step("browser navigation is redirected to /setup before a key exists", async () => {
    const r = await fetch(base + "/", { headers: { accept: "text/html" }, redirect: "manual" });
    if (r.status !== 302 || !String(r.headers.get("location")).endsWith("/setup")) throw new Error("status " + r.status);
  });
  await step("no default super admin exists (login with the old default fails)", async () => {
    const r = await j("POST", "/api/auth/login", { username: "admin", password: "Admin@VentIQ1" });
    if (r.status === 200) throw new Error("hardcoded super admin accepted");
  });
  await step("a bad key is refused", async () => {
    const r = await j("POST", "/api/desktop/license", { key: "POSIBLI1.bad.bad" });
    if (r.status === 200) throw new Error("accepted");
  });
  await step("a valid key is accepted", async () => {
    const r = await j("POST", "/api/desktop/license", { key: mintKey(tid, "Smoke Store") });
    if (r.status !== 200 || !r.data.ok) throw new Error(JSON.stringify(r.data));
    return `plan ${r.data.status.plan}, state ${r.data.status.state}`;
  });
  let recoveryCode;
  await step("owner setup creates the account once and hands out a recovery code", async () => {
    const r = await j("POST", "/api/desktop/setup", { username: "smokeowner", password: "Sm0ke-Pass-123" });
    if (r.status !== 201) throw new Error(r.status + " " + JSON.stringify(r.data));
    recoveryCode = r.data.recoveryCode;
    if (!/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/.test(String(recoveryCode))) throw new Error("no recovery code");
    const again = await j("POST", "/api/desktop/setup", { username: "second", password: "Sm0ke-Pass-123" });
    if (again.status === 201) throw new Error("setup ran twice");
  });
  let token;
  await step("owner signs in", async () => {
    const r = await j("POST", "/api/auth/login", { username: "smokeowner", password: "Sm0ke-Pass-123" });
    if (r.status !== 200) throw new Error(r.status + " " + JSON.stringify(r.data).slice(0, 200));
    token = r.data.token ?? r.data.accessToken;
    if (!token) throw new Error("no token in " + Object.keys(r.data));
  });
  await step("admin client and cashier app are served", async () => {
    const a = await fetch(base + "/", { headers: { accept: "text/html" } }); const k = await fetch(base + "/kiosk/", { headers: { accept: "text/html" } });
    if (a.status !== 200 || k.status !== 200) throw new Error(`admin ${a.status}, kiosk ${k.status}`);
  });
  await step("authenticated APIs answer (stores, items)", async () => {
    for (const u of ["/api/auth/me", "/api/stores", "/api/items"]) { const r = await j("GET", u, null, token); if (r.status >= 500) throw new Error(u + " -> " + r.status); }
  });
  await step("owner makes a new recovery code; the old one stops working", async () => {
    const wrong = await j("POST", "/api/desktop/recovery-code", { password: "not-the-password" }, token);
    if (wrong.status !== 401) throw new Error("wrong password gave " + wrong.status);
    const r = await j("POST", "/api/desktop/recovery-code", { password: "Sm0ke-Pass-123" }, token);
    if (r.status !== 200 || !r.data.recoveryCode) throw new Error(r.status + " " + JSON.stringify(r.data));
    const old = await j("POST", "/api/desktop/recover", { code: recoveryCode, password: "Unused-Pass-123" });
    if (old.status !== 401) throw new Error("old code gave " + old.status);
    recoveryCode = r.data.recoveryCode;
  });
  await step("forgot password: the recovery code sets a new owner password", async () => {
    const page = await fetch(base + "/recover", { headers: { accept: "text/html" } });
    if (page.status !== 200 || !(await page.text()).includes("recover-step")) throw new Error("/recover page " + page.status);
    const r = await j("POST", "/api/desktop/recover", { code: recoveryCode.toLowerCase(), password: "N3w-Smoke-Pass" });
    if (r.status !== 200 || r.data.username !== "smokeowner") throw new Error(r.status + " " + JSON.stringify(r.data));
    if (r.data.recoveryCode === recoveryCode) throw new Error("code not replaced");
    if ((await j("POST", "/api/auth/login", { username: "smokeowner", password: "Sm0ke-Pass-123" })).status === 200) throw new Error("old password still works");
    const l = await j("POST", "/api/auth/login", { username: "smokeowner", password: "N3w-Smoke-Pass" });
    if (l.status !== 200) throw new Error("new password refused: " + l.status);
  });
  await stop();
  await step("restart on the same data folder keeps the license and owner", async () => {
    await start();
    const r = await j("GET", "/api/desktop/license");
    if (!r.data.licensed) throw new Error("license lost");
    const l = await j("POST", "/api/auth/login", { username: "smokeowner", password: "N3w-Smoke-Pass" });
    if (l.status !== 200) throw new Error("owner lost: " + l.status);
  });
} catch {
  process.exitCode = 1;
} finally {
  await stop();
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed; data folder ${dataDir}`);
}
