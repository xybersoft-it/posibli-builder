// Publishes the installer built by `npm run desktop:dist` as a GitHub release; installed copies update from it.
//   node electron/release.mjs [--allow-unsigned] [--draft] [--notes "text"]
// Uploads Posibli-Setup-<version>.exe, its .blockmap and latest.yml (the update feed electron-updater reads)
// to the release v<version> of the repository in electron/publish.cjs, using the GitHub CLI (`gh`, signed in).
// Refuses when: the files are missing or from another version, latest.yml does not describe this installer,
// the release is already published (installed copies may have downloaded it: ship a new version instead), or
// the installer is unsigned and --allow-unsigned is not given.
//
// Steps: create a draft, upload each file, check GitHub's copies match the local files (size + sha256), then
// publish. Every GitHub call is retried with backoff, and a run that still fails leaves only an invisible draft:
// running the release again resumes it, skipping files that are already fully uploaded.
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

// GitHub calls are retried: on a slow or flaky connection one of a release's steps failing is routine, and every
// step below is safe to repeat. POSIBLI_RELEASE_RETRY_MS overrides the first wait (tests use 0).
const RETRY_WAITS = [1, 3, 9, 27].map((n) => n * Number(process.env.POSIBLI_RELEASE_RETRY_MS ?? 5000));
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function withRetry(what, attempt) {
  for (let i = 0; ; i++) {
    const r = attempt();
    if (r.status === 0) return r;
    const why = (r.stderr || r.error?.message || `exit ${r.status}`).toString().trim().split('\n').pop();
    if (i >= RETRY_WAITS.length) fail(`${what} failed ${i + 1} times (last: ${why}). Nothing is published yet; run the release again to resume.`);
    console.warn(`[desktop:release] ${what} failed (${why}); retrying in ${RETRY_WAITS[i] / 1000}s`);
    sleep(RETRY_WAITS[i]);
  }
}

// POSIBLI_RELEASE_VERSION / _DIR / _SKIP_PUSH_CHECK are for the tests (electron/__tests__/release.test.ts) only.
const version = process.env.POSIBLI_RELEASE_VERSION ?? JSON.parse(fs.readFileSync(path.join(root, '..', 'posibli-integration', 'package.json'), 'utf8')).version;
const tag = `v${version}`;
const releaseDir = process.env.POSIBLI_RELEASE_DIR ?? path.join(here, 'release');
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
// Drafts are invisible to installed copies, so an unfinished draft for this tag (an earlier run that lost its
// connection) is resumed; a published release is never touched.
function findRelease() {
  const r = withRetry('look up releases', () => run('gh', ['api', `repos/${repo}/releases?per_page=100`]));
  return JSON.parse(r.stdout).find((rel) => rel.tag_name === tag) ?? null;
}
const existing = findRelease();
if (existing && !existing.draft) {
  fail(`release ${tag} is already published. Installed copies may already have it, so do not replace it: bump the version in posibli-integration/package.json and build again.`);
}

// Tag the builder commit the installer was built from; say so when the working tree had changes.
const head = run('git', ['rev-parse', 'HEAD'], { cwd: root }).stdout.trim();
const dirty = run('git', ['status', '--porcelain'], { cwd: root }).stdout.trim() !== '';
const integration = run('git', ['rev-parse', '--short', 'HEAD'], { cwd: path.join(root, '..', 'posibli-integration') }).stdout.trim();
const pushed = run('git', ['branch', '-r', '--contains', head], { cwd: root }).stdout.trim() !== '';
if (!pushed && process.env.POSIBLI_RELEASE_SKIP_PUSH_CHECK !== '1') fail(`builder commit ${head.slice(0, 7)} is not on GitHub yet: push it first (the release tag points at it)`);

const notes = [
  option('--notes') ?? `Posibli ${version} for Windows.`,
  '',
  'Install: download `Posibli-Setup-' + version + '.exe` and run it. Installed copies update themselves.',
  '',
  `Built from posibli-builder ${head.slice(0, 7)}${dirty ? ' (with uncommitted changes)' : ''} and posibli-integration ${integration}.`,
  signed ? '' : '**Unsigned build:** Windows SmartScreen shows "Unknown publisher"; choose More info, then Run anyway.',
].join('\n');

const title = `Posibli ${version}`;
const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const local = files.map((file) => ({ file, name: path.basename(file), size: fs.statSync(file).size, digest: `sha256:${sha256(file)}` }));
// An asset counts as uploaded only when GitHub has all of it: same size and (when GitHub reports it) same sha256.
const matches = (asset, want) => asset && asset.state === 'uploaded' && asset.size === want.size && (!asset.digest || asset.digest === want.digest);

// 1. A draft to upload into: the unfinished one, or a new one.
let release = existing;
if (release) {
  console.log(`[desktop:release] resuming the unfinished draft of ${tag} (${release.assets.length} file(s) already on it)`);
} else {
  console.log(`[desktop:release] creating draft ${tag} on ${repo} (${signed ? 'signed' : 'UNSIGNED'})`);
  withRetry('create the draft', () => {
    // A create whose response was lost may still have made the draft: never make a second one.
    if (findRelease()) return { status: 0 };
    return run('gh', ['release', 'create', tag, '--repo', repo, '--draft', '--target', head, '--title', title, '--notes', notes], { stdio: 'inherit' });
  });
  release = findRelease();
  if (!release) fail(`created draft ${tag}, but GitHub does not list it`);
}

// 2. Upload whatever is missing or incomplete (an interrupted upload can leave a partial asset: --clobber replaces it).
for (const want of local) {
  const have = release.assets.find((a) => a.name === want.name);
  if (matches(have, want)) {
    console.log(`[desktop:release] ${want.name}: already uploaded`);
    continue;
  }
  console.log(`[desktop:release] uploading ${want.name} (${(want.size / 1048576).toFixed(1)} MB)`);
  withRetry(`upload ${want.name}`, () => run('gh', ['release', 'upload', tag, want.file, '--repo', repo, '--clobber'], { stdio: 'inherit' }));
}

// 3. Check GitHub holds exactly the local files before anyone can download them.
release = findRelease();
for (const want of local) {
  const have = release?.assets.find((a) => a.name === want.name);
  if (!matches(have, want)) fail(`${want.name} on the draft does not match the local file (size ${have?.size ?? 'none'} vs ${want.size}). Run the release again to re-upload it.`);
}
console.log('[desktop:release] all files on GitHub match the local build');

if (flag('--draft')) {
  console.log(`[desktop:release] done: draft ${release.html_url} (installed copies do not see it until it is published; run without --draft to publish)`);
  process.exit(0);
}

// 4. Publish. Retried: a publish whose response was lost may already have happened, which the check below sees.
withRetry('publish', () => {
  const now = findRelease();
  if (now && !now.draft) return { status: 0 };
  return run('gh', ['release', 'edit', tag, '--repo', repo, '--draft=false', '--target', head, '--title', title, '--notes', notes], { stdio: 'inherit' });
});
const published = findRelease();
if (!published || published.draft) fail(`publishing ${tag} did not take effect; run the release again to retry`);
console.log(`[desktop:release] done: ${published.html_url}`);
