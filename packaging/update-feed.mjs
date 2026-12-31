// Writes what an installed app reads to find its update, next to the asset it
// describes: Pi-Web-macos-arm64.json for Pi-Web-macos-arm64.zip. Both are
// attached to the release, and the app asks for the file at
// releases/latest/download/<name>. That is a plain download: api.github.com
// answers 60 anonymous requests an hour per address, which everyone behind one
// proxy or office network shares (#2385).
//
//   node packaging/update-feed.mjs <zip-or-exe> <version>
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

export function writeUpdateFeed(asset, version, repository = "agegr/pi-web") {
  const feed = asset.replace(/\.(zip|exe)$/, ".json");
  if (feed === asset) throw new Error(`not a release archive or installer: ${asset}`);
  writeFileSync(feed, `${JSON.stringify({
    version,
    url: `https://github.com/${repository}/releases/download/v${version}/${basename(asset)}`,
    sha256: createHash("sha256").update(readFileSync(asset)).digest("hex"),
  }, null, 2)}\n`);
  return feed;
}

// import.meta.main, as in slim-next.mjs.
if (import.meta.main) {
  const [asset, version, repository] = process.argv.slice(2);
  if (!asset || !version) throw new Error("usage: update-feed.mjs <zip-or-exe> <version>");
  console.log(`    ${writeUpdateFeed(asset, version, repository)}`);
}
