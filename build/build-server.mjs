// Bundles the desktop server into dist-desktop/server.cjs with the data-layer aliases and the cut-list
// stubs, then enforces the cut list: a cloud-only module reachable from the desktop entry fails the build.
//   node build/build-server.mjs
// The server code itself is posibli-integration's (sibling of builder/); only the entry, shims and output are here.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(root, ...p);
const app = (...p) => path.join(root, "..", "posibli-integration", ...p);
const norm = (p) => p.split(path.sep).join("/");

if (!fs.existsSync(at("data/generated/baseline.sql"))) { console.error("run `npm run desktop:generate` first"); process.exit(1); }

// Cloud-only modules: replaced by no-op stubs when something in the kept code imports them.
const STUBS = {
  "server/partners/routes-partner-management": `export const registerPartnerManagementRoutes = () => {}; export const managedSubscriptionFor = async () => null;`,
  "server/integrations/marketplaces/routes": `export const registerMarketplaceRoutes = () => {};`,
  "server/services/sandbox-reset": `const no = async () => { throw new Error("Demo accounts are not available in the desktop build"); }; export const resetSandbox = no; export const seedDemoTenant = no; export const startSandboxResetJob = () => {};`,
  // Settings › Scheduled Jobs imports every job, including these cut ones. The page doesn't offer them on the desktop
  // (SCHEDULED_JOBS_AVAILABLE, server/scheduled-jobs.ts), so they only need to bundle.
  "server/payments/reconcile-job": `export const JOB_KEY = "online-payments-reconcile"; export const DEFAULT_PATTERN = "*/2 * * * *";`,
  "server/payments/reconcile": `export const runOnlinePaymentsReconcileForOwner = async () => { throw new Error("Online payments are not available in the desktop build"); };`,
  "server/integrations/marketplaces/registry": `export const ownersUsingMarketplaces = async () => new Set(); export const ownersWithAnyMarketplace = async () => new Set();`,
  "server/integrations/marketplaces/sync-job": `export const JOB_KEY = "marketplace-stock-sync"; export const DEFAULT_PATTERN = "*/5 * * * *"; export const runMarketplaceStockSyncForOwner = async () => { throw new Error("Marketplaces are not available in the desktop build"); };`,
  "server/integrations/marketplaces/token-refresh-job": `export const JOB_KEY = "marketplace-token-refresh"; export const DEFAULT_PATTERN = "0 */6 * * *"; export const runMarketplaceTokenRefreshForOwner = async () => { throw new Error("Marketplaces are not available in the desktop build"); };`,
  // Guest folios: opened by a booking system, which the desktop never has (posibli-integration docs/GUEST_FOLIOS.md).
  "server/guest-folios/routes-guest-folios": `export const registerGuestFolioRoutes = () => {};`,
};
// Cut modules whose stand-in needs real code (it throws the kept code's own error class), kept as files here.
const STUB_FILES = {
  "server/guest-folios/guest-folios": at("server/stubs/guest-folios.ts"),
};
// Anything matching this in the final bundle's inputs is a build failure.
const CUT = /server\/(partners\/|licensing\/|payments\/|guest-folios\/|integrations\/marketplaces\/|platform\/(routes-kiosk-themes-admin|routes-platform-audit-logs|routes-store-unlink)|services\/(tenant-reset|sandbox-reset|tenant-reset-manifest))/;

const dataAlias = {
  mongoose: at("data/shim/mongoose.ts"),
  "@prisma/client": at("data/shim/prisma-client.ts"),
  "@prisma/adapter-pg": at("data/shim/adapter-pg.ts"),
};

const plugin = {
  name: "desktop",
  setup(b) {
    b.onResolve({ filter: /^(mongoose|@prisma\/client|@prisma\/adapter-pg)$/ }, (a) => ({ path: dataAlias[a.path] }));
    b.onResolve({ filter: /^\.{1,2}\// }, (a) => {
      const full = norm(path.resolve(a.resolveDir, a.path)).replace(/\.(ts|js)$/, "");
      const fileKey = Object.keys(STUB_FILES).find((k) => full.endsWith("/" + k));
      if (fileKey) return { path: STUB_FILES[fileKey] };
      const key = Object.keys(STUBS).find((k) => full.endsWith("/" + k));
      return key ? { path: key, namespace: "desktop-stub" } : undefined;
    });
    b.onLoad({ filter: /.*/, namespace: "desktop-stub" }, (a) => ({ contents: STUBS[a.path], loader: "js" }));
  },
};
function require_resolve(base) {
  for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts", "/index.js"]) if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
  return base;
}

// Native / unbundlable runtime packages stay external and are shipped in node_modules by the installer.
const external = ["better-sqlite3", "pg-native", "bufferutil", "utf-8-validate", "puppeteer", "puppeteer-core", "sharp", "canvas", "electron"];

fs.mkdirSync(at("dist-desktop"), { recursive: true });
const result = await build({
  entryPoints: [at("server/bundle-entry.ts")],
  outfile: at("dist-desktop/server.cjs"),
  platform: "node", format: "cjs", bundle: true, target: "node22",
  metafile: true, logLevel: "info", minify: false,
  loader: { ".sql": "text", ".html": "text", ".wasm": "binary", ".node": "file" },
  define: { "process.env.NODE_ENV": '"production"', "import.meta.url": "__importMetaUrl" },
  banner: { js: 'const __importMetaUrl = require("url").pathToFileURL(__filename).href;' },
  external, plugins: [plugin],
  alias: { "@shared": app("shared"), "@": app("client/src") },
});

const inputs = Object.keys(result.metafile.inputs).map(norm);
const leaked = inputs.filter((i) => !i.startsWith("desktop-stub:") && CUT.test(i));
if (leaked.length) { console.error("CUT modules reachable from the desktop entry:\n  " + leaked.join("\n  ")); process.exit(1); }
const size = (fs.statSync(at("dist-desktop/server.cjs")).size / 1048576).toFixed(1);
console.log(`dist-desktop/server.cjs ${size} MB, ${inputs.length} inputs, cut list clean`);
