import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseAnswer } from '../../scripts/derive/answer.js';
import {
  assemble,
  DERIVED_STAGE,
  derivedFiles,
  truthPackOf,
  writeTree,
} from '../../scripts/derive/assemble.js';
import {
  DEEP_SEA,
  MIRAGE,
  recorded,
  recordedRaw,
  REPO_ROOT,
  useTempDirs,
} from './helpers/derive.js';

/**
 * The assembler (`scripts/derive/assemble.ts`) turns an answer into an overlay
 * pack in the derived vocabulary: aliens named by colour, the supplied documents
 * renamed to match, and nothing of the true pack's naming left to leak back into a
 * repair message.
 */

const temp = useTempDirs();

describe('assembling an answer into a pack', () => {
  it('finds the pack that ships the stage', () => {
    expect(truthPackOf(REPO_ROOT, DEEP_SEA)).toBe('deep-sea');
    expect(truthPackOf(REPO_ROOT, MIRAGE)).toBe('mirage');
  });

  it('names aliens by colour and supplies what the answer does not state', () => {
    const assembly = assemble(REPO_ROOT, DEEP_SEA, recorded('ds-opus-t1'));
    expect(assembly.problems).toEqual([]);
    expect(assembly.correspondence.aliens).toEqual(DEEP_SEA.colours);
    const files = [...assembly.files.keys()];
    expect(files).toContain('aliens/purple.json');
    expect(files).toContain(`stages/${DERIVED_STAGE}.json`);
    expect(files.some((file) => file.startsWith('paths/supplied-dive-'))).toBe(true);
    const text = JSON.stringify([...assembly.files.values()]);
    for (const id of Object.values(DEEP_SEA.colours)) expect(text).not.toContain(`"${id}"`);
    const pink = assembly.files.get('aliens/pink.json') as Record<string, unknown>;
    expect(pink['hp']).toBe(2);
    expect(pink['hitSprites']).toEqual(['cyan']);
    expect(pink['sounds']).toBeUndefined();
  });

  it('reports a missing colour and an unknown one as problems', () => {
    const raw = recordedRaw('ds-opus-t1');
    const aliens = { ...(raw['aliens'] as Record<string, unknown>) };
    aliens['teal'] = aliens['green'];
    delete aliens['green'];
    const read = parseAnswer({ ...raw, aliens });
    if (!read.ok) throw new Error(read.problem);
    const assembly = assemble(REPO_ROOT, DEEP_SEA, read.answer);
    expect(assembly.problems.join('\n')).toMatch(/"teal" is not one of the enemy colours/);
    expect(assembly.problems.join('\n')).toMatch(/gives no "green" alien/);
  });

  it('drops wave and slot keys the schema has no use for, and says so', () => {
    const raw = recordedRaw('ds-opus-t1');
    const stage = raw['stage'] as { waves: Record<string, unknown>[] };
    const waves = stage.waves.map((wave, index) => (index === 0 ? { ...wave, note: 'x' } : wave));
    const read = parseAnswer({ ...raw, stage: { ...stage, waves } });
    if (!read.ok) throw new Error(read.problem);
    const assembly = assemble(REPO_ROOT, DEEP_SEA, read.answer);
    expect(assembly.notes.join('\n')).toMatch(/note/);
    const written = assembly.files.get(`stages/${DERIVED_STAGE}.json`) as {
      waves: Record<string, unknown>[];
    };
    expect(written.waves[0]?.['note']).toBeUndefined();
  });

  it('writes a tree the validator takes as its roots', () => {
    const tree = join(temp('derive-tree'), 'tree');
    writeTree(REPO_ROOT, assemble(REPO_ROOT, MIRAGE, recorded('mi-opus-t1')), tree);
    expect(readdirSync(join(tree, 'packs')).sort()).toEqual(['classic', 'derived']);
    expect(readdirSync(join(tree, 'variants'))).toEqual(['derived.json']);
    expect(readdirSync(join(tree, 'shelf'))).toEqual([]);
    expect(derivedFiles(tree)).toContain('pack.json');
  });
});
