// Bundles the Electron main process and preload into <out>/electron/ and copies the static shell assets.
//   node electron/build-shell.mjs [--out-dir dist-desktop]
// Output layout (everything the shell needs at runtime besides server.cjs / public/ / node_modules):
//   <out>/electron/main.js       main process (CommonJS)
//   <out>/electron/preload.js    sandboxed preload (single file)
//   <out>/electron/assets/       icon.png, host-info.html/.css/.js
//   <out>/entry.js               picks Back Office or Cashier (--cashier); the Cashier is cashier/build-cashier.mjs
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const argIdx = process.argv.indexOf('--out-dir');
const outRoot = path.resolve(root, argIdx > -1 ? process.argv[argIdx + 1] : 'dist-desktop');
const outDir = path.join(outRoot, 'electron');

// Native modules stay outside the bundle; stage.mjs ships them in node_modules.
const external = ['electron', 'better-sqlite3', 'serialport', '@serialport/*'];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const common = { platform: 'node', format: 'cjs', bundle: true, target: 'node22', external, logLevel: 'info', sourcemap: false };
await build({ ...common, entryPoints: [path.join(here, 'main.ts')], outfile: path.join(outDir, 'main.js') });
// The sandboxed preload may only require('electron'); it is bundled to a single self-contained file.
await build({ ...common, entryPoints: [path.join(here, 'preload.ts')], outfile: path.join(outDir, 'preload.js'), external: ['electron'] });

fs.cpSync(path.join(here, 'assets'), path.join(outDir, 'assets'), { recursive: true });
// The entry that picks Back Office or Cashier (package.json "main", written by stage.mjs).
fs.copyFileSync(path.join(here, 'entry.js'), path.join(outRoot, 'entry.js'));
console.log(`shell built into ${path.relative(root, outDir)}`);
