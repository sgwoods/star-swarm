import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { frameCount } from '../../scripts/derive/footage.js';
import {
  applyRedactions,
  BASE_NEUTRALISATIONS,
  baseEntryPaths,
  bundleSampler,
  contactArgs,
  forbiddenTokens,
  frameArgs,
  GUIDE_REDACTIONS,
  leakScan,
  redactGuide,
  tokenPattern,
} from '../../scripts/derive/kit.js';
import { platformNotes, taskSheet } from '../../scripts/derive/task.js';
import { DEEP_SEA, MIRAGE, REPO_ROOT, useTempDirs } from './helpers/derive.js';

/**
 * The kit (`scripts/derive/kit.ts`) is the whole of what a deriving model sees,
 * so it must not name the pack it is deriving. These tests build its text, everything
 * but the frames, for both footage entries and scan it, so a guide edit that adds a
 * pointer to a shipped pack fails here rather than leaking into the next derivation.
 */

const temp = useTempDirs();

/** The kit's text files, as `buildKit` writes them, without ffmpeg. */
function textKit(footage: typeof DEEP_SEA): string {
  const kit = temp('derive-kit');
  mkdirSync(join(kit, 'docs'), { recursive: true });
  writeFileSync(join(kit, 'TASK.md'), taskSheet(footage, baseEntryPaths(REPO_ROOT)));
  writeFileSync(join(kit, 'docs', 'platform-notes.md'), platformNotes(footage));
  writeFileSync(
    join(kit, 'docs', 'content-guide.md'),
    redactGuide(readFileSync(join(REPO_ROOT, 'docs', 'content-guide.md'), 'utf8')),
  );
  writeFileSync(
    join(kit, 'docs', 'schema.ts'),
    readFileSync(join(REPO_ROOT, 'src', 'content', 'schema.ts')),
  );
  cpSync(join(REPO_ROOT, 'packs', 'classic'), join(kit, 'classic'), { recursive: true });
  for (const rule of BASE_NEUTRALISATIONS) {
    const path = join(kit, 'classic', rule.file);
    writeFileSync(path, applyRedactions(readFileSync(path, 'utf8'), [rule], rule.file));
  }
  return kit;
}

describe('the kit is blind', () => {
  it.each([
    ['Deep Sea', DEEP_SEA],
    ['Mirage', MIRAGE],
  ])('names nothing of the %s pack', (_, footage) => {
    const tokens = forbiddenTokens(REPO_ROOT, footage);
    expect(tokens).toContain(footage.variant);
    expect(tokens).toContain(footage.stage);
    expect(leakScan(textKit(footage), tokens)).toEqual([]);
  });

  it('would catch a leak, as a whole word, with any separator', () => {
    const kit = temp('derive-leak');
    writeFileSync(join(kit, 'a.md'), 'the deep sea game\nfailure is not a lure\n');
    const leaks = leakScan(kit, ['deep-sea', 'lure']);
    expect(leaks.map((leak) => [leak.token, leak.line])).toEqual([
      ['deep-sea', 1],
      ['lure', 2],
    ]);
    expect(tokenPattern('lure').test('failure')).toBe(false);
  });

  it('applies each redaction exactly once, and fails loudly when one stops matching', () => {
    const guide = readFileSync(join(REPO_ROOT, 'docs', 'content-guide.md'), 'utf8');
    expect(() => applyRedactions(guide, GUIDE_REDACTIONS, 'guide')).not.toThrow();
    expect(() => applyRedactions('nothing here', GUIDE_REDACTIONS, 'guide')).toThrow(
      /matches guide 0 times/,
    );
    expect(redactGuide(guide)).not.toMatch(/<!--/);
  });
});

describe('the rest of the kit', () => {
  it('cuts exactly the stage, starting the frames at v000', () => {
    const args = frameArgs('clip.gif', DEEP_SEA, 'v%03d.png');
    expect(args.join(' ')).toContain(
      `between(n\\,${String(DEEP_SEA.firstFrame)}\\,${String(DEEP_SEA.lastFrame)})`,
    );
    expect(args.slice(args.indexOf('-start_number'), args.indexOf('-start_number') + 2)).toEqual([
      '-start_number',
      '0',
    ]);
    expect(frameCount(DEEP_SEA)).toBe(225);
    expect(frameCount(MIRAGE)).toBe(323);
    expect(contactArgs('clip.gif', DEEP_SEA, 'c.png').join(' ')).toContain('tile=10x8');
  });

  it('bundles a sampler that runs with no repository, and reads nothing outside its kit', async () => {
    const kit = temp('derive-sampler');
    mkdirSync(join(kit, 'tools'));
    await bundleSampler(REPO_ROOT, join(kit, 'tools', 'sample-path.mjs'), 6);
    cpSync(
      join(REPO_ROOT, 'packs', 'classic', 'paths', 'entry-long-row.json'),
      join(kit, 'p.json'),
    );
    const run = (arg: string): { code: number; out: string } => {
      try {
        const out = execFileSync(process.execPath, [join(kit, 'tools', 'sample-path.mjs'), arg], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { code: 0, out };
      } catch (error) {
        const err = error as { status?: number; stderr?: string };
        return { code: err.status ?? 1, out: err.stderr ?? '' };
      }
    };
    const inside = run(join(kit, 'p.json'));
    expect(inside.code).toBe(0);
    expect(inside.out.split('\n')[2]).toMatch(/^6 /);
    const outside = run(join(REPO_ROOT, 'packs', 'classic', 'paths', 'entry-long-row.json'));
    expect(outside.code).toBe(2);
    expect(outside.out).toMatch(/inside its own kit only/);
  });

  it('asks for the time base, the measurements and the priors the checks need', () => {
    const sheet = taskSheet(DEEP_SEA, baseEntryPaths(REPO_ROOT));
    expect(sheet).toContain('"timeBase": { "step0Frame": 0, "stepsPerFrame": 6 }');
    expect(sheet).toContain('"measurements"');
    expect(sheet).toContain('"priors"');
    expect(sheet).toMatch(
      /16 px\s+outside the 224x288 playfield, in either axis, in either mirror sense/,
    );
    expect(sheet).toContain('frames/v224.png');
    expect(platformNotes(DEEP_SEA)).toMatch(/top-left corner of its 16 x 16 sprite\s+cell/);
  });
});
