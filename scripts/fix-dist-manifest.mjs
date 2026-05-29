// Post-build fixup for the ng-packagr dist manifest.
//
// ng-packagr copies the source `files` field ("dist", "README.md", …) into
// dist/package.json verbatim. But the published package IS the dist folder, so
// a `files: ["dist", …]` field there would (wrongly) tell npm to look for a
// nested dist/dist and ship almost nothing. We drop `files` from the dist
// manifest so npm falls back to its default + the generated `.npmignore`,
// publishing the full APF output (fesm bundles, esm2022, type declarations)
// alongside the assets ng-packagr already copied (README, CHANGELOG, LICENSE).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const distManifest = resolve(here, '..', 'dist', 'package.json');

if (!existsSync(distManifest)) {
  // eslint-disable-next-line no-console
  console.warn(`[allstak-angular] ${distManifest} not found — skipping manifest fixup`);
  process.exit(0);
}

const pkg = JSON.parse(readFileSync(distManifest, 'utf8'));
if ('files' in pkg) {
  delete pkg.files;
  writeFileSync(distManifest, `${JSON.stringify(pkg, null, 2)}\n`);
  // eslint-disable-next-line no-console
  console.log('[allstak-angular] stripped stale `files` field from dist/package.json');
}
