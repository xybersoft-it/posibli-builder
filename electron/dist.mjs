// Packs the Cashier (unpacked, no installer) or builds the single installer that contains both programs.
//   node electron/dist.mjs suite|cashier [--dir]
// Sets POSIBLI_PRODUCT for electron-builder.cjs, then runs electron-builder.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const product = process.argv[2];
if (!['suite', 'cashier'].includes(product)) {
  console.error('usage: node electron/dist.mjs suite|cashier [--dir]');
  process.exit(1);
}
// --x64 explicitly: with --dir electron-builder ignores win.target's arch and builds for the host CPU
// (arm64 on Apple silicon), which lands in win-arm64-unpacked and ships no matching serialport binary.
// The target must follow --win directly (`--win nsis`), so --x64 comes after it.
// --publish never: uploading is a separate, deliberate step (electron/release.mjs).
const args = ['electron-builder', '--win', process.argv.includes('--dir') || product === 'cashier' ? '--dir' : 'nsis', '--x64', '--publish', 'never', '--config', path.join(here, 'electron-builder.cjs')];
const result = spawnSync('npx', args, { stdio: 'inherit', shell: true, env: { ...process.env, POSIBLI_PRODUCT: product } });
process.exit(result.status ?? 1);
