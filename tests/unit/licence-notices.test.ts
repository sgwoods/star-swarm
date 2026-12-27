import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  dependencyLicence,
  formatThirdPartyNotices,
  PROJECT_LICENCE_FILE,
  runtimeDependencies,
  THIRD_PARTY_NOTICES_FILE,
} from '../../scripts/licence-notices.js';
import { licenceFiles } from '../../vite.config.js';

/**
 * The published game is a copy of this project and of what it bundles, and MIT
 * asks that its notice travel with every copy. So a build carries the project's
 * `LICENSE` and the bundled dependencies' licences (`scripts/licence-notices.ts`),
 * and this builds the bundle to see that it does — a claim about the build is
 * settled by the build.
 */

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

describe('the bundle, built, carries its licences', () => {
  const files = new Map<string, string>();

  beforeAll(async () => {
    // The real build, from the real config, kept in memory: nothing is written.
    const { build } = await import('vite');
    const result = await build({ root: REPO_ROOT, logLevel: 'silent', build: { write: false } });
    for (const output of Array.isArray(result) ? result : [result]) {
      if (!('output' in output)) throw new Error('expected a build, not a watcher');
      for (const item of output.output) {
        if (item.type === 'asset') {
          files.set(item.fileName, Buffer.from(item.source).toString('utf8'));
        }
      }
    }
  });

  it("ships the project's LICENSE beside index.html, byte for byte", () => {
    expect(files.get(PROJECT_LICENCE_FILE)).toBe(readFileSync(join(REPO_ROOT, 'LICENSE'), 'utf8'));
  });

  it("ships the third-party notices, with zod's licence as zod ships it", () => {
    const notices = files.get(THIRD_PARTY_NOTICES_FILE);
    expect(notices).toBeDefined();
    const zod = readFileSync(join(REPO_ROOT, 'node_modules', 'zod', 'LICENSE'), 'utf8');
    expect(notices).toContain(zod.trimEnd());
  });

  it('carries a notice for every runtime dependency', () => {
    const notices = files.get(THIRD_PARTY_NOTICES_FILE) ?? '';
    const dependencies = runtimeDependencies(REPO_ROOT);
    // The check is only as good as its list: zod is the one that reaches the game.
    expect(dependencies).toContain('zod');
    for (const name of dependencies) {
      expect(notices).toContain(dependencyLicence(REPO_ROOT, name).text.trimEnd());
    }
  });

  it('emits them from a plugin that only exists in a build', () => {
    expect(licenceFiles().apply).toBe('build');
  });
});

describe('the notices document', () => {
  it('heads each licence with the package, its version and its SPDX id', () => {
    const text = formatThirdPartyNotices([
      { name: 'alpha', version: '1.2.3', spdx: 'MIT', text: 'Alpha licence.\n\n' },
      { name: 'beta', version: '0.1.0', spdx: undefined, text: 'Beta licence.' },
    ]);
    expect(text).toContain('alpha 1.2.3 (MIT)\n-----------------\n\nAlpha licence.\n');
    expect(text).toContain('beta 0.1.0\n----------\n\nBeta licence.\n');
    expect(text.indexOf('alpha')).toBeLessThan(text.indexOf('beta'));
  });

  it('refuses a dependency that ships no licence file, rather than ship it unnoticed', () => {
    const root = mkdtempSync(join(tmpdir(), 'star-swarm-licences-'));
    try {
      writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { bare: '1' } }));
      mkdirSync(join(root, 'node_modules', 'bare'), { recursive: true });
      writeFileSync(
        join(root, 'node_modules', 'bare', 'package.json'),
        JSON.stringify({ name: 'bare', version: '1.0.0', license: 'MIT' }),
      );
      expect(runtimeDependencies(root)).toEqual(['bare']);
      expect(() => dependencyLicence(root, 'bare')).toThrow(/ships no licence file/);

      writeFileSync(join(root, 'node_modules', 'bare', 'LICENCE.md'), 'Bare licence.\n');
      expect(dependencyLicence(root, 'bare')).toEqual({
        name: 'bare',
        version: '1.0.0',
        spdx: 'MIT',
        text: 'Bare licence.\n',
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
