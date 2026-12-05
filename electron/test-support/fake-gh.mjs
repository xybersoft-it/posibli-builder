#!/usr/bin/env node
// A stand-in for the GitHub CLI, for electron/__tests__/release.test.ts. Keeps releases in a JSON file
// (FAKE_GH_STATE) and fails on purpose as told by state.failures:
//   { "api": n }            the next n `gh api` calls fail (connection error)
//   { "upload": n }         the next n uploads fail, leaving a partial asset behind
//   { "publishLost": n }    the next n publishes take effect but report a connection error
//   { "create": n }         the next n creates make the draft but report a connection error
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const stateFile = process.env.FAKE_GH_STATE;
const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 1));
const args = process.argv.slice(2);
state.calls = [...(state.calls ?? []), args.slice(0, 2).join(' ')];
const failing = (kind) => {
  if ((state.failures?.[kind] ?? 0) > 0) {
    state.failures[kind]--;
    return true;
  }
  return false;
};
const lost = () => {
  save();
  console.error('error connecting to api.github.com');
  process.exit(1);
};
const opt = (name) => args[args.indexOf(name) + 1];
const release = (tag) => state.releases.find((r) => r.tag_name === tag);

const [cmd, sub] = args;
if (cmd === '--version') console.log('gh version 0.0.0 (fake)');
else if (cmd === 'auth') {
  /* signed in */
} else if (cmd === 'repo') console.log('PUBLIC');
else if (cmd === 'api') {
  if (failing('api')) lost();
  console.log(JSON.stringify(state.releases));
} else if (cmd === 'release' && sub === 'create') {
  const tag = args[2];
  state.releases.push({ tag_name: tag, draft: true, target: opt('--target'), body: opt('--notes'), html_url: `https://example.test/${tag}`, assets: [] });
  if (failing('create')) lost();
} else if (cmd === 'release' && sub === 'upload') {
  const [tag, file] = [args[2], args[3]];
  const rel = release(tag);
  const name = path.basename(file);
  const bytes = fs.readFileSync(file);
  rel.assets = rel.assets.filter((a) => a.name !== name);
  if (failing('upload')) {
    rel.assets.push({ name, size: Math.floor(bytes.length / 2), state: 'starter' });
    lost();
  }
  rel.assets.push({ name, size: bytes.length, state: 'uploaded', digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}` });
  state.uploads = (state.uploads ?? 0) + 1;
} else if (cmd === 'release' && sub === 'edit') {
  const rel = release(args[2]);
  if (args.includes('--draft=false')) rel.draft = false;
  rel.target = opt('--target');
  if (failing('publishLost')) lost();
} else {
  console.error(`fake gh: unsupported ${args.join(' ')}`);
  process.exit(2);
}
save();
