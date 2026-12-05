// Bundles the cashier app's main process and preload into <out>/cashier/ and copies its static assets.
//   node cashier/build-cashier.mjs [--out-dir dist-desktop]
// The Cashier runs in the Back Office's Electron (entry.js starts it with --cashier), so it is built into the
// same app directory; stage.mjs then ships the node_modules both need.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const argIdx = process.argv.indexOf('--out-dir');
const outRoot = path.resolve(root, argIdx > -1 ? process.argv[argIdx + 1] : 'dist-desktop');
const outDir = path.join(outRoot, 'cashier');

const external = ['electron', 'serialport', '@serialport/*'];
fs.rmSync(outDir, { recursive: true, force: true }); // only cashier/: the rest of the app dir is other steps' output
fs.mkdirSync(outDir, { recursive: true });

const common = { platform: 'node', format: 'cjs', bundle: true, target: 'node22', external, logLevel: 'info', sourcemap: false };
await build({ ...common, entryPoints: [path.join(here, 'main.ts')], outfile: path.join(outDir, 'main.js') });
await build({ ...common, entryPoints: [path.join(here, 'preload.ts')], outfile: path.join(outDir, 'preload.js'), external: ['electron'] });

fs.cpSync(path.join(here, 'assets'), path.join(outDir, 'assets'), { recursive: true });
fs.copyFileSync(path.join(root, 'electron', 'assets', 'icon.png'), path.join(outDir, 'assets', 'icon.png'));
console.log(`cashier built into ${path.relative(root, outDir)}`);
