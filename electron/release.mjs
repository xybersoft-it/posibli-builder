// Publishes the installer built by `npm run desktop:dist` as a GitHub release; installed copies update from it.
//   node electron/release.mjs [--allow-unsigned] [--draft] [--notes "text"]
// Uploads Posibli-Setup-<version>.exe, its .blockmap and latest.yml (the update feed electron-updater reads)
// to the release v<version> of the repository in electron/publish.cjs, using the GitHub CLI (`gh`, signed in).
// Refuses when: the files are missing or from another version, latest.yml does not describe this installer,
// the release already exists (installed copies may have downloaded it: ship a new version instead), or the
// installer is unsigned and --allow-unsigned is not given.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const require = createRequire(import.meta.url);
const publish = require('./publish.cjs');
const repo = `${publish.owner}/${publish.repo}`;
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i > -1 ? args[i + 1] : undefined;
};
const fail = (msg) => {
  console.error(`[desktop:release] ${msg}`);
  process.exit(1);
};
const run = (cmd, cmdArgs, opts = {}) => spawnSync(cmd, cmdArgs, { encoding: 'utf8', ...opts });

const version = JSON.parse(fs.readFileSync(path.join(root, '..', 'posibli-integration', 'package.json'), 'utf8')).version;
const tag = `v${version}`;
const releaseDir = path.join(here, 'release');
const exe = path.join(releaseDir, `Posibli-Setup-${version}.exe`);
const files = [exe, `${exe}.blockmap`, path.join(releaseDir, 'latest.yml')];
for (const f of files) if (!fs.existsSync(f)) fail(`missing ${path.relative(root, f)}: run \`npm run desktop:dist\` first (version ${version})`);

// latest.yml must describe exactly this installer, or every installed copy would reject the download.
const latest = fs.readFileSync(files[2], 'utf8');
const field = (name) => (latest.match(new RegExp(`^${name}:\\s*(.+)$`, 'm')) ?? [])[1]?.trim().replace(/^['"]|['"]$/g, '');
if (field('version') !== version) fail(`latest.yml is for version ${field('version')}, the installer is ${version}: rebuild with \`npm run desktop:dist\``);
const sha512 = createHash('sha512').update(fs.readFileSync(exe)).digest('base64');
if (field('sha512') !== sha512) fail('latest.yml does not match the installer (sha512 differs): rebuild with `npm run desktop:dist`');
if (field('path') !== path.basename(exe)) fail(`latest.yml points to ${field('path')}, not ${path.basename(exe)}`);

// Authenticode: a signed PE has a non-empty certificate table (data directory 4).
function isSigned(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(4096);
    fs.readSync(fd, buf, 0, buf.length, 0);
    const pe = buf.readUInt32LE(0x3c);
    if (buf.toString('latin1', pe, pe + 4) !== 'PE\0\0') return false;
    const opt = pe + 24;
    const dirs = opt + (buf.readUInt16LE(opt) === 0x20b ? 112 : 96);
    return buf.readUInt32LE(dirs + 4 * 8 + 4) > 0;
  } finally {
    fs.closeSync(fd);
  }
}
const signed = isSigned(exe);
if (!signed && !flag('--allow-unsigned')) {
  fail('the installer is not signed: Windows warns on every install and update. Sign it (SIGNING.md), or pass --allow-unsigned to publish anyway.');
}

if (run('gh', ['--version']).status !== 0) fail('the GitHub CLI (gh) is not installed');
if (run('gh', ['auth', 'status']).status !== 0) fail('gh is not signed in: run `gh auth login`');
const view = run('gh', ['repo', 'view', repo, '--json', 'visibility', '-q', '.visibility']);
if (view.status !== 0) fail(`cannot see ${repo}: ${view.stderr.trim()}`);
if (view.stdout.trim() !== 'PUBLIC') {
  fail(`${repo} is ${view.stdout.trim().toLowerCase()}: installed copies cannot download from it without a token. Make it public first.`);
}
if (run('gh', ['release', 'view', tag, '--repo', repo]).status === 0) {
  fail(`release ${tag} already exists. Installed copies may already have it, so do not replace it: bump the version in posibli-integration/package.json and build again.`);
}

// Tag the builder commit the installer was built from; say so when the working tree had changes.
const head = run('git', ['rev-parse', 'HEAD'], { cwd: root }).stdout.trim();
const dirty = run('git', ['status', '--porcelain'], { cwd: root }).stdout.trim() !== '';
const integration = run('git', ['rev-parse', '--short', 'HEAD'], { cwd: path.join(root, '..', 'posibli-integration') }).stdout.trim();
const pushed = run('git', ['branch', '-r', '--contains', head], { cwd: root }).stdout.trim() !== '';
if (!pushed) fail(`builder commit ${head.slice(0, 7)} is not on GitHub yet: push it first (the release tag points at it)`);

const notes = [
  option('--notes') ?? `Posibli ${version} for Windows.`,
  '',
  'Install: download `Posibli-Setup-' + version + '.exe` and run it. Installed copies update themselves.',
  '',
  `Built from posibli-builder ${head.slice(0, 7)}${dirty ? ' (with uncommitted changes)' : ''} and posibli-integration ${integration}.`,
  signed ? '' : '**Unsigned build:** Windows SmartScreen shows "Unknown publisher"; choose More info, then Run anyway.',
].join('\n');

console.log(`[desktop:release] creating ${flag('--draft') ? 'draft ' : ''}release ${tag} on ${repo} (${signed ? 'signed' : 'UNSIGNED'})`);
const create = run('gh', ['release', 'create', tag, ...files, '--repo', repo, '--target', head, '--title', `Posibli ${version}`, '--notes', notes, ...(flag('--draft') ? ['--draft'] : [])], { stdio: 'inherit' });
if (create.status !== 0) fail('gh release create failed');
console.log(`[desktop:release] done: https://github.com/${repo}/releases/tag/${tag}${flag('--draft') ? ' (draft: installed copies do not see it until it is published)' : ''}`);
