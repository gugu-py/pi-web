# Local releases for gugu-py/pi-web

GitHub hosts the source and artifacts. Builds run locally. No npm publication, Docker push, desktop build or Pages deployment happens on a tag push.

## First release

Use a clean `main` checkout with [local build prerequisites](LOCAL_BUILD.md), `npm ci`, Git push access and a current GitHub CLI. Run `gh auth login --hostname github.com` if needed. Check `git remote get-url --push origin` points to `gugu-py/pi-web` on github.com (SSH or HTTPS).

```sh
git fetch origin
git status -sb
git log --oneline origin/main..HEAD
gh release list -R gugu-py/pi-web -L 5
npm run release:dry -- patch
```

Review any unfinished drafts and all unpushed commits: a release pushes **all of main**. Dry mode only previews the target and operations. SemVer `patch` on `0.28.1-beta.1` gives `0.28.1`, not `0.28.2`. Substitute `minor`, `major` or a higher exact version such as `0.28.1-beta.2`. Prerelease versions are marked as such on GitHub.

## Choose one command

```sh
npm run release -- patch --local-only  # test the next version; no Git or GitHub writes
npm run release -- patch --draft       # push main + tag, upload, leave unpublished
npm run release -- patch               # push main + tag, upload and publish
```

Use the `--` separator so npm passes flags to the release script. `--skip-checks` skips lint, separate typechecking and unit tests only. The isolated production build, clean installation, CLI version, build ID and checksum checks still run. Use `npm run pack:local` for a package without a bump.

After building successfully, a remote release commits `package.json` and `package-lock.json`, tags the commit and pushes both atomically. `dist/v<version>/` contains the tarball, SHA-256, generated notes and retry metadata. Keep it until verified. Local-only packages go under `dist/local/` so they cannot overwrite a pending upload.

## Review and publish a draft

```sh
tag=v0.28.1  # substitute your tag
gh release view "$tag" -R gugu-py/pi-web --json isDraft,assets
# Edit dist/$tag/release-notes.md, then:
gh release edit "$tag" -R gugu-py/pi-web --notes-file "dist/$tag/release-notes.md" --draft=false --latest=false
```

Tarball-only releases deliberately leave **Latest** on the last desktop release: installed apps fetch `/releases/latest/download/` feeds. Link directly to the versioned tarball. To promote a full stable desktop release, build [both platforms](LOCAL_BUILD.md), attach both architectures' Windows EXEs and ZIPs, macOS ZIPs and matching JSON feeds using `gh release upload`. Check `packaging/update-feed.mjs` and the manual workflow examples for feed generation. Windows feeds must describe EXEs, not ZIPs. Verify URLs, checksums and installers before choosing `--latest` instead.

## Failures and recovery

- Before the commit: fix the error and rerun. If a Git hook rejected the commit, inspect `git diff` and `git diff --cached` and restore only the generated version changes before rerunning.
- Push or upload failure: keep the release commit, tag and `dist/v<version>/` intact. Fix connectivity or authentication, then `npm run release:retry` on that same clean commit. It reuses the saved draft setting and checksums and will not overwrite a published release. If a tag failed to be created, first verify the saved commit and create the missing lightweight tag there.
- If GitHub accepted a draft but the response was lost, inspect it on GitHub and finish manually. Do not delete or retag a published version. For a bad release, reinstall the previous tarball and release a new patch with the fix.
- To verify, download the published `.tgz` and `.sha256` to an empty directory with `gh release download "$tag" -R gugu-py/pi-web -p '*.tgz*'` and run `sha256sum -c *.sha256`.

## Keeping CI off

Repository **Settings → Actions → General → Disable actions** is the primary switch. Verify with `gh api repos/gugu-py/pi-web/actions/permissions --jq .enabled` (expect `false`). After upstream merges, keep `.github/workflows/` dispatch-only and retain the local scripts in `package.json`. The workflows are references, not release prerequisites. If Actions is ever re-enabled, review them first: manual runs can publish assets, images or Pages.
