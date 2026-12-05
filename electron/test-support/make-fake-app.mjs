// Builds a throw-away app directory (fake server.cjs + public/ + shell + node_modules) for smoke tests when the
// real dist-desktop/ is not available. NEVER writes into dist-desktop/.
//   node electron/test-support/make-fake-app.mjs [outDir]    (default electron/test-support/.fake-app)
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = path.resolve(process.argv[2] ?? path.join(here, '.fake-app'));
if (path.basename(out) === 'dist-desktop') {
  console.error('refusing to write a fake into dist-desktop/');
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'public'), { recursive: true });
fs.writeFileSync(path.join(out, 'public', 'index.html'), '<!doctype html><title>Posibli fake</title><h1 id="ok">fake client from public/</h1>');

await build({
  entryPoints: [path.join(here, 'fake-server.ts')],
  outfile: path.join(out, 'server.cjs'),
  platform: 'node', format: 'cjs', bundle: true, target: 'node22',
  external: ['better-sqlite3'], logLevel: 'warning',
});

const run = (args) => {
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run([path.join(here, '..', 'build-shell.mjs'), '--out-dir', out]);
run([path.join(here, '..', 'stage.mjs'), '--app-dir', out]);
console.log('fake app ready:', out);
