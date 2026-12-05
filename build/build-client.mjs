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
const run = (label, cwd, args) => {
  const r = spawnSync("npx", args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) { console.error(`[build-client] ${label} failed`); process.exit(1); }
};

run("admin client", app, ["vite", "build", "--outDir", out, "--emptyOutDir"]);
if (fs.existsSync(kioskDir)) {
  // vite only (no `tsc` gate): type-checking the cashier app is its own project's job.
  run("kiosk", kioskDir, ["vite", "build", "--base", "/kiosk/", "--outDir", path.join(out, "kiosk"), "--emptyOutDir"]);
} else {
  console.warn(`[build-client] ${kioskDir} not found: building without the cashier app`);
}
console.log("client assets in", out);
