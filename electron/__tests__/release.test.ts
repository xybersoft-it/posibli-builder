// electron/release.mjs against a fake GitHub CLI (test-support/fake-gh.mjs) that fails on purpose.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const here = path.dirname(new URL(import.meta.url).pathname);
const script = path.resolve(here, '..', 'release.mjs');
const fakeGh = path.resolve(here, '..', 'test-support', 'fake-gh.mjs');
const VERSION = '9.9.9';
const EXE = `Posibli-Setup-${VERSION}.exe`;

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

interface Asset { name: string; size: number; state: string; digest?: string }
interface Rel { tag_name: string; draft: boolean; assets: Asset[] }
interface State { releases: Rel[]; failures?: Record<string, number>; calls?: string[]; uploads?: number }

function setup(state: Partial<State> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posibli-release-'));
  dirs.push(dir);
  const build = path.join(dir, 'release');
  fs.mkdirSync(build);
  const exe = Buffer.from('MZ not really an installer '.repeat(500));
  fs.writeFileSync(path.join(build, EXE), exe);
  fs.writeFileSync(path.join(build, `${EXE}.blockmap`), 'blockmap');
  const sha512 = createHash('sha512').update(exe).digest('base64');
  fs.writeFileSync(path.join(build, 'latest.yml'), `version: ${VERSION}\nfiles:\n  - url: ${EXE}\n    sha512: ${sha512}\n    size: ${exe.length}\npath: ${EXE}\nsha512: ${sha512}\n`);
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${fakeGh}" "$@"\n`, { mode: 0o755 });
  const stateFile = path.join(dir, 'gh-state.json');
  fs.writeFileSync(stateFile, JSON.stringify({ releases: [], ...state }));
  const release = (...args: string[]) =>
    spawnSync(process.execPath, [script, '--allow-unsigned', ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        FAKE_GH_STATE: stateFile,
        POSIBLI_RELEASE_DIR: build,
        POSIBLI_RELEASE_VERSION: VERSION,
        POSIBLI_RELEASE_SKIP_PUSH_CHECK: '1',
        POSIBLI_RELEASE_RETRY_MS: '0',
      },
    });
  const read = (): State => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const write = (s: State) => fs.writeFileSync(stateFile, JSON.stringify(s));
  return { release, read, write, build };
}

const uploaded = (rel: Rel) => rel.assets.filter((a) => a.state === 'uploaded').map((a) => a.name).sort();
const ALL = [EXE, `${EXE}.blockmap`, 'latest.yml'].sort();

describe('desktop:release', () => {
  it('creates a draft, uploads every file, then publishes', () => {
    const { release, read } = setup();
    const r = release();
    expect(r.status, r.stderr).toBe(0);
    const [rel] = read().releases;
    expect(rel.draft).toBe(false);
    expect(uploaded(rel)).toEqual(ALL);
  });

  it('retries a failed upload, replacing the partial file', () => {
    const { release, read } = setup({ failures: { upload: 2 } });
    const r = release();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toMatch(/upload .* failed .*retrying/);
    const [rel] = read().releases;
    expect(rel.draft).toBe(false);
    expect(rel.assets).toHaveLength(3);
    expect(uploaded(rel)).toEqual(ALL);
  });

  it('a publish whose response was lost is not repeated blindly, and ends published', () => {
    const { release, read } = setup({ failures: { publishLost: 1 } });
    const r = release();
    expect(r.status, r.stderr).toBe(0);
    expect(read().releases[0].draft).toBe(false);
  });

  it('a create whose response was lost does not make a second draft', () => {
    const { release, read } = setup({ failures: { create: 1 } });
    const r = release();
    expect(r.status, r.stderr).toBe(0);
    expect(read().releases).toHaveLength(1);
  });

  it('gives up after repeated failures, leaving only a draft, and the next run resumes it', () => {
    const { release, read, write } = setup({ failures: { upload: 99 } });
    const first = release();
    expect(first.status).toBe(1);
    expect(first.stderr).toMatch(/Nothing is published yet; run the release again to resume/);
    expect(read().releases).toHaveLength(1);
    expect(read().releases[0].draft).toBe(true);

    // Connection back: the same draft is finished and published, no second release.
    write({ ...read(), failures: {} });
    const second = release();
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toMatch(/resuming the unfinished draft/);
    expect(read().releases).toHaveLength(1);
    expect(read().releases[0].draft).toBe(false);
    expect(uploaded(read().releases[0])).toEqual(ALL);
  });

  it('resumes an unfinished draft, uploading only what is missing or incomplete', () => {
    const { release, read, write } = setup();
    // An earlier run: draft made, blockmap and latest.yml up, the installer only half uploaded.
    expect(release('--draft').status).toBe(0);
    const s = read();
    const exe = s.releases[0].assets.find((a) => a.name === EXE)!;
    exe.state = 'starter';
    exe.size = 10;
    write({ ...s, uploads: 0 });

    const r = release();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/latest\.yml: already uploaded/);
    expect(read().uploads).toBe(1); // only the installer
    expect(read().releases[0].draft).toBe(false);
  });

  it('re-uploads a file whose content on GitHub differs from the local one', () => {
    const { release, read, write } = setup();
    expect(release('--draft').status).toBe(0);
    const s = read();
    s.releases[0].assets.find((a) => a.name === 'latest.yml')!.digest = 'sha256:0000';
    write({ ...s, uploads: 0 });
    const r = release();
    expect(r.status, r.stderr).toBe(0);
    expect(read().uploads).toBe(1);
  });

  it('refuses a release that is already published', () => {
    const { release } = setup({ releases: [{ tag_name: `v${VERSION}`, draft: false, assets: [] }] });
    const r = release();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/already published/);
  });

  it('--draft uploads and checks but does not publish', () => {
    const { release, read } = setup();
    const r = release('--draft');
    expect(r.status, r.stderr).toBe(0);
    expect(read().releases[0].draft).toBe(true);
    expect(uploaded(read().releases[0])).toEqual(ALL);
  });

  it('refuses when latest.yml does not match the installer', () => {
    const { release, build } = setup();
    fs.appendFileSync(path.join(build, EXE), 'changed');
    const r = release();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/sha512 differs/);
  });
});
