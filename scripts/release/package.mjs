import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export function run(command, args, cwd = process.cwd(), capture = false) {
  return execFileSync(command, args, {
    cwd, encoding: 'utf8', stdio: ['inherit', capture ? 'pipe' : 'inherit', 'inherit'],
  })?.trim();
}

export function files(tag, local = false) {
  const dir = resolve('dist', ...(local ? ['local'] : []), tag);
  const name = `pi-web-${tag.slice(1)}.tgz`;
  return { dir, name, tar: join(dir, name), sum: join(dir, `${name}.sha256`),
    notes: join(dir, 'release-notes.md'), state: join(dir, 'release.json') };
}

export function checksum({ tar, name }) {
  return `${createHash('sha256').update(readFileSync(tar)).digest('hex')}  ${name}\n`;
}

// Build only committed sources, without touching the running server's .next or loading local .env files.
export function build(head, tag, output, check) {
  const temp = mkdtempSync(join(tmpdir(), 'pi-web-release-'));
  const src = join(temp, 'source');
  const npm = (...args) => run(process.execPath, [process.env.npm_execpath, ...args], src);
  try {
    run('git', ['clone', '--quiet', '--shared', '--no-checkout', '.', src]);
    run('git', ['checkout', '--quiet', '--detach', head], src);
    const version = tag.slice(1);
    const current = JSON.parse(readFileSync(join(src, 'package.json'))).version;
    if (current !== version) npm('version', version, '--no-git-tag-version', '--ignore-scripts');
    npm('ci', '--prefer-offline', '--no-audit', '--no-fund');
    if (check) npm('run', 'check');
    npm('run', 'build');
    const packed = run(process.execPath, [process.env.npm_execpath, 'pack', '--silent', '--pack-destination', temp], src, true);
    const tar = join(temp, packed);
    const prefix = join(temp, 'install');
    npm('install', '--global', '--prefix', prefix, '--prefer-offline', '--no-audit', '--no-fund', tar);
    const installed = join(prefix, process.platform === 'win32' ? '' : 'lib', 'node_modules', '@agegr', 'pi-web');
    const actual = run(process.execPath, [join(installed, 'bin/pi-web.js'), '--version'], temp, true);
    if (actual !== version || !readFileSync(join(installed, '.next/BUILD_ID'), 'utf8').trim()) {
      throw new Error(`Installation check failed for ${tag}: ${actual}`);
    }
    mkdirSync(output.dir, { recursive: true });
    copyFileSync(tar, output.tar);
    writeFileSync(output.sum, checksum(output));
    console.log(output.tar);
    return ['package.json', 'package-lock.json'].map(file => [file, readFileSync(join(src, file))]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
