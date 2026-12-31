import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const entry = resolve('scripts/release/run.mjs');

test('fork workflows only run on manual dispatch', () => {
  const dir = '.github/workflows';
  for (const name of readdirSync(dir).filter(name => /\.ya?ml$/.test(name))) {
    const yaml = readFileSync(join(dir, name), 'utf8');
    assert.match(yaml, /^on:\n  workflow_dispatch:\n\npermissions:/m, name);
  }
});

test('local release pushes only after checks and resumes a failed draft upload without rebuilding', { skip: process.platform === 'win32' }, t => {
  const root = mkdtempSync(join(tmpdir(), 'release-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, GIT_ALLOW_PROTOCOL: 'file', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_COMMITTER_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.org', GIT_COMMITTER_EMAIL: 'test@example.org',
    npm_execpath: join(root, 'npm.cjs'), PATH: `${root}:${process.env.PATH}` };
  const cwd = join(root, 'project');
  const git = (...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main', cwd);
  git('init', '-q', '--bare', join(root, 'remote'));
  const put = (path, text) => writeFileSync(join(root, path), text, { mode: 0o755 });
  put('project/.gitignore', 'dist/\n');
  put('project/package.json', '{"version":"1.0.0"}');
  put('project/package-lock.json', '{}');
  git('-C', cwd, 'add', '.');
  git('-C', cwd, 'commit', '-qm', 'Initial');
  git('-C', cwd, 'remote', 'add', 'origin', join(root, 'remote'));
  git('-C', cwd, 'push', '-q', 'origin', 'main');
  // Keep all Git operations local, including the simulated GitHub URL check.
  put('git', `#!/bin/sh
PATH="\${PATH#*:}"
case "$1" in
  remote) echo https://github.com/gugu-py/pi-web.git ;;
  ls-remote) exec git ls-remote origin refs/heads/main refs/tags/v1.0.1 ;;
  *) exec git "$@" ;;
esac\n`);
  put('gh', `#!/bin/sh
case "$2" in
  view) if [ "$1" = repo ]; then echo ADMIN; else echo '{"isDraft":true,"url":"draft"}'; fi ;;
  create) echo draft ;;
  upload) test -f ../ready ;;
  edit) touch ../published ;;
  *) exit 1 ;;
esac\n`);
  put('npm.cjs', `const fs = require('node:fs');
const [cmd, arg, ...args] = process.argv.slice(2);
if (cmd === 'version') fs.writeFileSync('package.json', JSON.stringify({version:arg}));
if (cmd === 'pack') { fs.writeFileSync(args.at(-1)+'/test.tgz','test'); console.log('test.tgz'); }
if (cmd === 'install') {
  const dir = args[1]+'/lib/node_modules/@agegr/pi-web';
  for (const sub of ['bin','.next']) fs.mkdirSync(dir+'/'+sub, {recursive:true});
  fs.writeFileSync(dir+'/bin/pi-web.js', 'console.log("1.0.1")');
  fs.writeFileSync(dir+'/.next/BUILD_ID','test');
}`);
  const invoke = (...args) => spawnSync(process.execPath, [entry, ...args], { cwd, env, encoding: 'utf8' });
  const dry = invoke('dry', 'patch');
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(git('-C', cwd, 'tag'), '');
  const first = invoke('release', 'patch');
  assert.match(first.stderr, /gh release upload/);
  assert.equal(git('-C', 'remote', 'rev-parse', 'main'), git('-C', cwd, 'rev-parse', 'v1.0.1'));
  put('ready', '');
  put('npm.cjs', 'process.exit(1)');
  const tar = 'project/dist/v1.0.1/pi-web-1.0.1.tgz';
  put(tar, 'bad');
  assert.match(invoke('retry').stderr, /checksum mismatch/);
  put(tar, 'test');
  const retry = invoke('retry');
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(readFileSync(join(root, 'published'), 'utf8'), '');
});
