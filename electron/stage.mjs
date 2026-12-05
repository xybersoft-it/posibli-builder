// Prepares the app directory for electron-builder: writes its own package.json and copies the runtime
// node_modules (only what the shell and server.cjs load at run time, never the root's 1000+ dev packages).
//   node electron/stage.mjs [--app-dir dist-desktop]
//
// Why a separate app directory: the root package.json lists the whole cloud stack (React, puppeteer, ...),
// and electron-builder would pack every production dependency of it. server.cjs is already bundled, so the
// installer only needs the packages that are `external` in the bundles (see RUNTIME_PACKAGES).
//
// Expected in the app dir before this runs: server.cjs, public/ (built by build), electron/ (build-shell.mjs).
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
// The app being packaged: its package.json gives the installer's version.
const appRoot = path.resolve(root, '..', 'posibli-integration');
const argIdx = process.argv.indexOf('--app-dir');
// Two programs are staged by this one script: the back office (default) and the cashier (--profile cashier).
const profIdx = process.argv.indexOf('--profile');
const profile = profIdx > -1 ? process.argv[profIdx + 1] : 'backoffice';
if (!['backoffice', 'cashier'].includes(profile)) throw new Error(`unknown profile ${profile}`);
const isCashier = profile === 'cashier';
const appDir = path.resolve(root, argIdx > -1 ? process.argv[argIdx + 1] : process.env.POSIBLI_APP_DIR || (isCashier ? 'dist-cashier' : 'dist-desktop'));

// Packages the shell itself loads (left external by build-shell.mjs).
// The back office keeps its data in SQLite; the cashier only talks to a printer.
const SHELL_PACKAGES = isCashier ? ['serialport'] : ['better-sqlite3', 'serialport'];
// Optional/legacy requires that the server bundle guards with try/catch or that never apply on Windows.
const NEVER_SHIP = new Set(['electron', 'pg-native', 'encoding', 'bufferutil', 'utf-8-validate', 'puppeteer', 'puppeteer-core']);

const rootNodeModules = path.join(root, 'node_modules');

// Packages server.cjs leaves external are discovered from the bundle itself, so a new external added by
// build/build-server.mjs is shipped without touching this file. POSIBLI_EXTRA_RUNTIME_PACKAGES=a,b adds more.
function externalsOf(bundleFile) {
  const found = new Set();
  const text = fs.readFileSync(bundleFile, 'utf8');
  for (const m of text.matchAll(/require\("([^"./][^"]*)"\)/g)) {
    const spec = m[1];
    const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
    if (builtinModules.includes(name) || name.startsWith('node:') || NEVER_SHIP.has(name)) continue;
    found.add(name);
  }
  return [...found];
}
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function fail(message) {
  console.error(`[desktop:stage] ${message}`);
  process.exit(1);
}

const mainEntry = isCashier ? 'cashier' : 'electron';
for (const required of isCashier ? ['cashier/main.js', 'cashier/preload.js'] : ['server.cjs', 'electron/main.js', 'electron/preload.js']) {
  if (!fs.existsSync(path.join(appDir, required))) {
    fail(`${path.relative(root, path.join(appDir, required))} is missing. Build the server bundle (node build/build-server.mjs) and the shell (npm run desktop:build:shell) first.`);
  }
}
if (!isCashier && !fs.existsSync(path.join(appDir, 'public'))) {
  console.warn('[desktop:stage] warning: no public/ directory next to server.cjs; the app will serve the API only.');
}

const RUNTIME_PACKAGES = [
  ...new Set([
    ...SHELL_PACKAGES,
    ...(isCashier ? [] : externalsOf(path.join(appDir, 'server.cjs'))),
    ...(process.env.POSIBLI_EXTRA_RUNTIME_PACKAGES?.split(',').filter(Boolean) ?? []),
  ]),
];

// Transitive closure of runtime dependencies, resolved against the root install (hoisted layout).
function packageDir(name) {
  const dir = path.join(rootNodeModules, ...name.split('/'));
  return fs.existsSync(path.join(dir, 'package.json')) ? dir : null;
}
const needed = new Map(); // name -> version
const queue = [...RUNTIME_PACKAGES];
while (queue.length) {
  const name = queue.shift();
  if (needed.has(name)) continue;
  const dir = packageDir(name);
  if (!dir) {
    // Optional dependencies (other platforms' binaries) are legitimately absent.
    if (RUNTIME_PACKAGES.includes(name)) fail(`runtime package ${name} is not installed in the root node_modules`);
    continue;
  }
  const pkg = readJson(path.join(dir, 'package.json'));
  needed.set(name, pkg.version);
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
    if (/-wasm32$/.test(dep)) continue; // WebAssembly fallbacks are never used where a native build exists
    queue.push(dep);
  }
}

// Fresh node_modules every time so the installer never carries stale packages.
const outModules = path.join(appDir, 'node_modules');
fs.rmSync(outModules, { recursive: true, force: true });

// Parts of a package that are only needed to compile it, or are binaries for other platforms.
const PLATFORM_DIRS = /^(darwin|linux|linuxmusl|android|freebsd|openbsd|win32)-/;
function keep(pkgName) {
  return (src) => {
    const base = path.basename(src);
    const parent = path.basename(path.dirname(src));
    if (parent === 'prebuilds' && base !== 'win32-x64' && base !== 'win32-x64.node' && (PLATFORM_DIRS.test(base) || /\.node$/.test(base))) return false;
    if (pkgName === 'better-sqlite3' && (base === 'deps' || base === 'src' || base === 'binding.gyp')) return false; // C++ sources: prebuilt binary is used
    return true;
  };
}
for (const [name] of needed) {
  const dir = packageDir(name);
  fs.cpSync(dir, path.join(outModules, ...name.split('/')), { recursive: true, filter: keep(name), dereference: true });
}

const rootPkg = readJson(path.join(appRoot, 'package.json'));
const dependencies = Object.fromEntries([...needed].filter(([n]) => RUNTIME_PACKAGES.includes(n)).map(([n, v]) => [n, v]));
fs.writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify(
    {
      name: isCashier ? 'posibli-cashier' : 'posibli-back-office',
      productName: isCashier ? 'Posibli Cashier' : 'Posibli Back Office',
      version: rootPkg.version,
      description: isCashier
        ? 'Posibli cashier: the till window and receipt printer for this PC.'
        : 'Posibli back office: point of sale and inventory management, running offline on this PC.',
      author: 'Xybersoft',
      license: 'UNLICENSED',
      private: true,
      main: `${mainEntry}/main.js`,
      dependencies,
    },
    null,
    2,
  ),
);

// Only the Windows x64 binary is shipped; make sure it is actually there.
const sqliteBinary = path.join(outModules, 'better-sqlite3', 'prebuilds', 'win32-x64.node');
if (!isCashier && !fs.existsSync(sqliteBinary)) {
  fail('better-sqlite3 has no win32-x64 prebuilt binary in this install, and the desktop build does not compile native code.');
}
console.log(`[desktop:stage] ${path.relative(root, appDir) || '.'}: package.json + ${needed.size} runtime packages (${[...needed.keys()].join(', ')})`);
