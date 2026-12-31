import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import semver from 'semver';
import { build, checksum, files, run } from './package.mjs';

const repo = 'gugu-py/pi-web';
const git = (...args) => run('git', args, process.cwd(), true);
const gh = (...args) => run('gh', [...args, '--repo', `github.com/${repo}`], process.cwd(), true);
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const requireTrue = (ok, message) => { if (!ok) throw new Error(message); };

function preflight(tag, retry) {
  const urls = git('remote', 'get-url', '--push', '--all', 'origin').split('\n');
  requireTrue(urls.length === 1 && /^(?:git@github\.com:|https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)gugu-py\/pi-web(?:\.git)?$/.test(urls[0]), `Expected origin push URL for ${repo}`);
  requireTrue(git('branch', '--show-current') === 'main', 'Release from main');
  const permission = run('gh', ['repo', 'view', `github.com/${repo}`, '--json', 'viewerPermission', '--jq', '.viewerPermission'], process.cwd(), true);
  requireTrue(['ADMIN', 'MAINTAIN', 'WRITE'].includes(permission), 'GitHub write access required');
  const remote = git('ls-remote', urls[0], 'refs/heads/main', `refs/tags/${tag}`);
  const main = remote.split('\n').find(line => line.endsWith('refs/heads/main'))?.split('\t')[0];
  const tagged = remote.split('\n').find(line => line.endsWith(`refs/tags/${tag}`))?.split('\t')[0];
  requireTrue(main && git('merge-base', main, 'HEAD') === main, 'Sync main with origin first');
  if (retry) requireTrue(!tagged || (tagged === git('rev-parse', 'HEAD') && tagged === main), 'Remote tag or branch mismatch');
  else requireTrue(!tagged && !git('tag', '--list', tag), `Tag ${tag} already exists`);
  return Boolean(tagged);
}

function publish(tag, out, state, pushed) {
  requireTrue(state.commit === git('rev-parse', 'HEAD') && state.commit === git('rev-parse', `refs/tags/${tag}`), 'HEAD and tag must match the saved release commit');
  requireTrue(state.checksum === checksum(out) && state.checksum === readFileSync(out.sum, 'utf8'), 'Package checksum mismatch');
  if (!pushed) run('git', ['push', '--atomic', 'origin', 'HEAD:refs/heads/main', `refs/tags/${tag}`]);
  if (!state.url) {
    state.url = gh('release', 'create', tag, '--verify-tag', '--draft', '--title', tag, '--notes-file', out.notes,
      ...(semver.prerelease(tag) ? ['--prerelease'] : []));
    writeFileSync(out.state, JSON.stringify(state));
  }
  const draft = JSON.parse(gh('release', 'view', tag, '--json', 'isDraft,url'));
  requireTrue(draft.isDraft && draft.url === state.url, 'Refusing to replace an unrelated or published release');
  gh('release', 'upload', tag, out.tar, out.sum, '--clobber');
  // Desktop updaters use /latest; a tarball-only release must not displace their feeds.
  if (!state.draft) gh('release', 'edit', tag, '--draft=false', '--latest=false');
  console.log(state.draft ? state.url : `https://github.com/${repo}/releases/tag/${tag}`);
}

function main() {
  const mode = process.argv[2];
  // npm consumes flags placed before the separator. Never turn a local preview into a push.
  for (const flag of ['local_only', 'draft', 'dry', 'dry_run', 'skip_checks']) {
    requireTrue(!process.env[`npm_config_${flag}`], 'Pass flags after -- (example: npm run release -- patch --local-only). For a preview use npm run release:dry -- patch.');
  }
  const { values, positionals } = parseArgs({ args: process.argv.slice(3), allowPositionals: true,
    options: { draft: { type: 'boolean' }, 'skip-checks': { type: 'boolean' }, 'local-only': { type: 'boolean' } } });
  const pack = mode === 'pack', retry = mode === 'retry', dry = mode === 'dry';
  requireTrue(['pack', 'retry', 'dry', 'release'].includes(mode), 'Unknown release command');
  const current = json('package.json').version;
  const bump = positionals[0];
  const version = ['major', 'minor', 'patch'].includes(bump) ? semver.inc(current, bump) : bump;
  if (pack || retry) requireTrue(!positionals.length && !Object.keys(values).length, `${mode} takes no arguments`);
  else requireTrue(positionals.length === 1 && semver.valid(version) === version && semver.gt(version, current), 'Specify patch, minor, major or a higher exact version');
  const tag = `v${pack || retry ? current : version}`;
  const local = pack || values['local-only'];
  requireTrue(!local || !values.draft, 'A local build cannot create a draft');
  const out = files(tag, local);
  const head = git('rev-parse', 'HEAD');
  console.log(`${head.slice(0, 8)} → ${tag} → ${local ? out.dir : `${repo} (${values.draft ? 'draft' : 'release'})`}`);
  if (dry) {
    console.log(`Would ${values['skip-checks'] ? 'skip checks' : 'run checks'}, build, pack and test installation${local ? '' : ', commit, tag, push and upload'}. No changes made.`);
    return;
  }
  const clean = () => requireTrue(git('rev-parse', 'HEAD') === head && !git('status', '--porcelain'), 'Commit changes first; releases use a clean HEAD');
  clean();
  const pushed = !local && preflight(tag, retry);
  if (retry) return publish(tag, out, json(out.state), pushed);
  requireTrue(!existsSync(out.state), 'Saved release exists; use release:retry');
  const manifests = build(head, tag, out, !pack && !values['skip-checks']);
  const previous = git('tag', '--merged', head, '--sort=-creatordate', '--list', 'v*').split('\n')[0];
  const changes = git('log', '--no-merges', '--format=- %s', previous ? `${previous}..${head}` : head);
  const url = `https://github.com/${repo}/releases/download/${tag}/${out.name}`;
  writeFileSync(out.notes, `## Pi Web ${tag} · Everyday\n\n${changes}\n\n### Node.js\n\n\`\`\`sh\nnpm install -g ${url}\n# or\npnpm add -g ${url}\n\`\`\`\n\nSHA-256: \`${checksum(out).split(' ')[0]}\`\n`);
  if (local) return;
  clean();
  preflight(tag, false);
  for (const [path, data] of manifests) writeFileSync(path, data);
  run('git', ['commit', '-m', `Release ${tag}`, '--', ...manifests.map(([path]) => path)]);
  const state = { commit: git('rev-parse', 'HEAD'), checksum: checksum(out), draft: Boolean(values.draft) };
  writeFileSync(out.state, JSON.stringify(state));
  git('tag', '--no-sign', tag, state.commit);
  publish(tag, out, state, false);
}

try { main(); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
