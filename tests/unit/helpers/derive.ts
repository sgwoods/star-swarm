import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach } from 'vitest';

import { type Answer, parseAnswer } from '../../../scripts/derive/answer.js';
import { findFootage, type StageFootage } from '../../../scripts/derive/footage.js';

/**
 * Recorded answers from the scouts' runs (`tests/fixtures/derive/README.md`), so
 * the pipeline's tests need no model.
 */

export const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
export const FIXTURES = join(REPO_ROOT, 'tests', 'fixtures', 'derive');

export const DEEP_SEA: StageFootage = findFootage('docs/media/m4-forge.gif', 'reef-1');
export const MIRAGE: StageFootage = findFootage('docs/media/m3-mirage.gif', 'mirage-1');

export type Recorded =
  | 'ds-oracle'
  | 'ds-opus-t1'
  | 'ds-opus-eyes-r0'
  | 'ds-opus-eyes2'
  | 'ds-sonnet-t2'
  | 'mi-opus-t1-r0'
  | 'mi-opus-t1'
  | 'mi-opus-eyes1';

export function recordedRaw(name: Recorded): Record<string, unknown> {
  return JSON.parse(readFileSync(join(FIXTURES, 'answers', `${name}.json`), 'utf8')) as Record<
    string,
    unknown
  >;
}

export function recorded(name: Recorded): Answer {
  const read = parseAnswer(recordedRaw(name));
  if (!read.ok) throw new Error(`${name}: ${read.problem}`);
  return read.answer;
}

/** A reply as a model would write it: some prose, then the answer in a json block. */
export function replyOf(raw: unknown): string {
  return `Measured and fitted.\n\n\`\`\`json\n${JSON.stringify(raw, null, 2)}\n\`\`\`\n\n- Z1. No.\n`;
}

/** A fresh temporary directory, removed after the test. */
export function useTempDirs(): (prefix: string) => string {
  const dirs: string[] = [];
  afterEach(() => {
    while (dirs.length > 0) rmSync(dirs.pop() as string, { recursive: true, force: true });
  });
  return (prefix) => {
    const dir = mkdtempSync(join(tmpdir(), `star-swarm-${prefix}-`));
    dirs.push(dir);
    return dir;
  };
}
