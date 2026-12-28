import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { assemble, writeTree } from '../../scripts/derive/assemble.js';
import { gateFeedback, parseGateOutput, quickGate } from '../../scripts/derive/gate.js';
import { DEEP_SEA, FIXTURES, MIRAGE, recorded, REPO_ROOT, useTempDirs } from './helpers/derive.js';

/**
 * The gate's feedback (`scripts/derive/gate.ts`). The scouts sent the
 * validator's exact message back by hand and one round fixed it every time, so
 * the pipeline sends the same lines, grouped by file as the validator prints them.
 *
 * Both recorded failures are the 16 px entry margin, one on each axis: the Deep
 * Sea answer's mirrored image leaves through the right edge, and the Mirage one
 * leaves through the bottom.
 */

const temp = useTempDirs();

function treeFor(answer: Parameters<typeof assemble>[2], footage = DEEP_SEA): string {
  const tree = join(temp('derive-gate'), 'tree');
  writeTree(REPO_ROOT, assemble(REPO_ROOT, footage, answer), tree);
  return tree;
}

describe('the gate, as a repair message', () => {
  it('reads the problem lines out of what validate-packs prints, grouping kept', () => {
    const output = readFileSync(join(FIXTURES, 'validate-packs-failure.txt'), 'utf8');
    expect(parseGateOutput(output)).toEqual([
      'derived/stages/derived-1.json:',
      '  playability entry: derived-1 as stage 1 of derived (rank A): orange #18 strays to (33.0, 306.0) on its entry, more than 16 px outside the 224×288 playfield',
    ]);
  });

  it('passes a recorded answer the scouts saw pass', () => {
    expect(quickGate(treeFor(recorded('ds-opus-t1'))).passed).toBe(true);
  });

  it('catches the mirrored image straying off the side', () => {
    const result = quickGate(treeFor(recorded('ds-opus-eyes-r0')));
    expect(result.passed).toBe(false);
    expect(result.problems.join('\n')).toMatch(/purple #1 strays to \(249\.0, 33\.0\)/);
  });

  it('catches an entry straying off the bottom', () => {
    const result = quickGate(treeFor(recorded('mi-opus-t1-r0'), MIRAGE));
    expect(result.passed).toBe(false);
    expect(result.problems.join('\n')).toMatch(/orange #18 strays to \(33\.0, 306\.0\)/);
  });

  it('sends the lines verbatim, fenced, with the derived vocabulary explained', () => {
    const text = gateFeedback(quickGate(treeFor(recorded('ds-opus-eyes-r0'))), 'quick') ?? '';
    expect(text).toContain('```\nderived/stages/derived-1.json:\n  playability entry:');
    expect(text).toMatch(/your stage is `derived-1`/);
    expect(
      gateFeedback({ passed: true, problems: [], output: '', seconds: 0 }, 'full'),
    ).toBeUndefined();
  });
});
