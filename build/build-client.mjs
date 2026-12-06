// Builds the admin client (/) and the cashier/kiosk app (/kiosk/) into dist-desktop/public.
//   node build/build-client.mjs
// The admin client is posibli-integration's, the kiosk is posibli-kiosk's (both siblings of builder/).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = path.resolve(root, "..", "posibli-integration");
const out = path.join(root, "dist-desktop", "public");
const kioskDir = path.resolve(root, "..", "posibli-kiosk", "client");
const fail = (msg) => { console.error(`[build-client] ${msg}`); process.exit(1); };
const run = (label, cwd, args, env = {}) => {
  const r = spawnSync("npx", args, { cwd, stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, ...env } });
  if (r.status !== 0) fail(`${label} failed`);
};

// The kiosk's own .env is set up for web/dev use (e.g. VITE_API_BASE_URL=http://127.0.0.1:5006). Inside the desktop
// app the cashier must call the Back Office that served it, so these are pinned here. Vite gives variables already in
// the environment priority over .env files, so whatever the kiosk checkout's .env says cannot leak into the build.
const KIOSK_DESKTOP_ENV = {
  VITE_API_BASE_URL: "",   // same-origin: /api on the Back Office that served /kiosk/
  VITE_DASHBOARD_URL: "",  // "Open Dashboard" goes to this Back Office's own /sso
  VITE_API_TOKEN: "",      // never ship a bearer token in the bundle
  VITE_STORE_ID: "",       // the store is chosen on the device, not baked in
  VITE_STORE_NAME: "",     // receipt header falls back to "Posibli" until the store's layout syncs
  VITE_STORE_ADDRESS: "",
  VITE_STORE_PHONE: "",
};

// Values from the kiosk's .env files that the pinning above must keep out of the bundle.
function kioskEnvValues() {
  const values = new Set(["127.0.0.1:5006", "localhost:5006"]);
  for (const name of [".env", ".env.local", ".env.production", ".env.production.local"]) {
    const file = path.join(kioskDir, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m || !(m[1] in KIOSK_DESKTOP_ENV)) continue;
      const v = m[2].replace(/^(['"])(.*)\1$/, "$2");
      if (v.length >= 4) values.add(v.replace(/\/+$/, ""));
    }
  }
  return values;
}

function assertNoLeaks(dir, values) {
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => /\.(js|html)$/.test(f));
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    for (const v of values) {
      if (text.includes(v)) fail(`${path.relative(root, f)} contains "${v}" from the kiosk's dev settings; the desktop cashier must use same-origin /api`);
    }
  }
}

run("admin client", app, ["vite", "build", "--outDir", out, "--emptyOutDir"]);
if (!fs.existsSync(kioskDir)) fail(`${kioskDir} not found: the installer would ship without the cashier app`);
// vite only (no `tsc` gate): type-checking the cashier app is its own project's job.
const kioskOut = path.join(out, "kiosk");
run("kiosk", kioskDir, ["vite", "build", "--base", "/kiosk/", "--outDir", kioskOut, "--emptyOutDir"], KIOSK_DESKTOP_ENV);
assertNoLeaks(kioskOut, kioskEnvValues());
console.log("client assets in", out);
