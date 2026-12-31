# Local builds

Use Node.js 22.19+ (24 recommended), npm and Git. Run from the checkout root:

```sh
npm ci
npm run dev                       # http://127.0.0.1:30141
```

For a production server, stop any `npm start` using this checkout before `npm run build && npm start`. A rebuild replaces `.next/`. If native dependencies fail to install, check npm's install-script warnings and the compiler prerequisites for `node-pty`.

## Installable package

Commit your changes first. `npm run pack:local` builds the current version in an isolated temporary clone, installs dependencies from the lockfile using the npm cache, runs a production build and smoke-tests a fresh npm install. It doesn't run lint, typechecking as a separate step or unit tests; use `npm run check` for those. Allow several GB of temporary space and network access for missing packages. Set `TMPDIR` on Unix if `/tmp` is small.

```sh
npm run pack:local
version=$(node -p "require('./package.json').version")
cd "dist/local/v$version"
sha256sum -c "pi-web-$version.tgz.sha256"  # macOS: shasum -a 256 -c ...
npm install -g "./pi-web-$version.tgz"
pi-web --version
```

This replaces any global installation with the same package name. For publishing see [releases](release.md).

## Optional targets

- **Docker:** configure `.env` as in [docker.md](docker.md), then `docker compose up --build -d`. Check `docker context show` and `docker buildx ls` if builds still run remotely. For a registry image, build from the release checkout with `docker build -t ghcr.io/gugu-py/pi-web:<version> .` (replace `<version>`). Only after authenticating to GHCR, explicitly `docker push ghcr.io/gugu-py/pi-web:<version>`.
- **macOS:** on a Mac with Xcode command-line tools, use `ARCH=arm64 PI_WEB_TARBALL="$PWD/dist/v$version/pi-web-$version.tgz" packaging/macos/build-app.sh`.
- **Windows:** in Git Bash with the [.NET, Visual Studio and Inno Setup prerequisites](../packaging/windows/build-app.sh), use `ARCH=x64 REQUIRE_LAUNCHER=1 PI_WEB_TARBALL="$PWD/dist/v$version/pi-web-$version.tgz" packaging/windows/build-app.sh`.

Run desktop commands from the matching release checkout after `npm ci`, setting `version` as above. Copy the verified tarball into that path on each build machine, or substitute its absolute path. Repeat with the other `ARCH` (`x64` or `arm64`). The scripts write to `out/`. Test installation and updating before distributing desktop assets.
