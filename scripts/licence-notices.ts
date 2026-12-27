/**
 * The licence texts a published build has to carry, read from where they live.
 *
 * MIT asks that its notice travel with "all copies or substantial portions of the
 * Software", and the hosted game is a copy of this project and of every runtime
 * dependency bundled into it. So `vite build` emits two files beside `index.html`
 * (the plugin in `vite.config.ts` is the only caller):
 *
 * - {@link PROJECT_LICENCE_FILE}: the repository's own `LICENSE`, byte for byte.
 * - {@link THIRD_PARTY_NOTICES_FILE}: the licence of each package in
 *   `package.json`'s `dependencies` — the packages that reach the bundle; dev
 *   dependencies never do — read from that package's installed copy.
 *
 * **No licence text is written down here.** Each one is the file its owner ships,
 * found in `node_modules`, so a dependency that changes its licence changes the
 * notice, and one added to `dependencies` joins it without anybody remembering to.
 * A dependency with no licence file fails the build rather than ship without one.
 *
 * Node-only: it reads the file system. `tests/unit/licence-notices.test.ts` builds
 * the bundle and holds both files to their sources.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** The project's licence, at the root of a build. Same name as in the repository. */
export const PROJECT_LICENCE_FILE = 'LICENSE';

/** The bundled dependencies' licences, at the root of a build. */
export const THIRD_PARTY_NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';

/** A licence file, as packages name one: `LICENSE`, `LICENCE.md`, `COPYING`, … */
const LICENCE_FILE = /^(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/i;

/** One bundled package and the licence it ships. */
export interface DependencyLicence {
  readonly name: string;
  readonly version: string;
  /** The `license` field of its `package.json`, or `undefined` if it has none. */
  readonly spdx: string | undefined;
  /** The text of its licence file, as installed. */
  readonly text: string;
}

/** The project's own `LICENSE`. */
export function projectLicence(root: string): string {
  return readFileSync(join(root, PROJECT_LICENCE_FILE), 'utf8');
}

/** The names in `package.json`'s `dependencies`, sorted. */
export function runtimeDependencies(root: string): string[] {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
  };
  return Object.keys(manifest.dependencies ?? {}).sort();
}

/** Read one installed package's licence, resolving it the way the bundler does. */
export function dependencyLicence(root: string, name: string): DependencyLicence {
  const require = createRequire(join(root, 'package.json'));
  const manifestPath = require.resolve(`${name}/package.json`);
  const directory = dirname(manifestPath);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    version?: string;
    license?: string;
  };
  const file = readdirSync(directory)
    .sort()
    .find((entry) => LICENCE_FILE.test(entry));
  if (file === undefined) {
    throw new Error(
      `${name} ships no licence file in ${directory}, so the build cannot carry its notice`,
    );
  }
  return {
    name,
    version: manifest.version ?? 'unknown',
    spdx: manifest.license,
    text: readFileSync(join(directory, file), 'utf8'),
  };
}

/** The third-party notices document for a set of bundled packages. Pure. */
export function formatThirdPartyNotices(licences: readonly DependencyLicence[]): string {
  const sections = licences.map((licence) => {
    const heading = `${licence.name} ${licence.version}${licence.spdx === undefined ? '' : ` (${licence.spdx})`}`;
    return `${heading}\n${'-'.repeat(heading.length)}\n\n${licence.text.trimEnd()}\n`;
  });
  return [
    'Star Swarm bundles the following third-party software. Each is distributed',
    'under the licence reproduced below, as its owner ships it.',
    '',
    ...sections,
  ].join('\n');
}

/** Both files a build emits, keyed by the name each is emitted under. */
export function licenceNotices(root: string): Record<string, string> {
  return {
    [PROJECT_LICENCE_FILE]: projectLicence(root),
    [THIRD_PARTY_NOTICES_FILE]: formatThirdPartyNotices(
      runtimeDependencies(root).map((name) => dependencyLicence(root, name)),
    ),
  };
}
