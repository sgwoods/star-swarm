import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { assemble, writeTree } from '../../scripts/derive/assemble.js';
import type { StageFootage } from '../../scripts/derive/footage.js';
import { scoreTree } from '../../scripts/derive/pipeline.js';
import type { Score } from '../../scripts/derive/score.js';
import {
  DEEP_SEA,
  MIRAGE,
  type Recorded,
  recorded,
  REPO_ROOT,
  useTempDirs,
} from '../unit/helpers/derive.js';

/**
 * The scoring harness (`scripts/derive/score.ts`) against the scouts' published
 * numbers. These answers are the scouts' own subjects, and each figure below is
 * one their report states. The harness is a port of their scripts, so reproducing
 * them is the evidence that it measures what they measured. The one deliberate
 * change is the path comparison, which samples each path into the true wave's own
 * homes rather than slots chosen by hand, so its ranges sit within a few hundredths
 * of theirs and are checked loosely.
 */

const temp = useTempDirs();

function score(name: Recorded, footage: StageFootage): Score {
  const answer = recorded(name);
  const assembly = assemble(REPO_ROOT, footage, answer);
  const tree = join(temp('derive-score'), 'tree');
  writeTree(REPO_ROOT, assembly, tree);
  return scoreTree(REPO_ROOT, footage, tree, assembly, answer);
}

describe('the benchmark reproduces the scouts’ numbers', () => {
  it('scores the true stage, written as an answer, as exact', () => {
    const result = score('ds-oracle', DEEP_SEA);
    expect(result.entry.entryPhaseVisibleOnly.cappedMeanPx).toBe(0);
    expect(result.dives.settledPhase.cappedMeanPx).toBe(0);
    expect(result.fields.formation.score).toBe(1);
  });

  it('Deep Sea, Opus with measurements: 0.76 px entering, 0 diving, every enemy home', () => {
    const result = score('ds-opus-t1', DEEP_SEA);
    expect(result.summary['aliens']).toBe('9/9');
    expect(result.fields.formation.score).toBe(1);
    expect(result.fields.waves.score).toBe(0.94);
    expect(result.fields.waves.observableScore).toBe(0.958);
    expect(result.entry.entryPhaseVisibleOnly.cappedMeanPx).toBe(0.76);
    expect(result.dives.settledPhase.cappedMeanPx).toBe(0);
    expect(result.summary['same slot as truth']).toBe('26/26');
  });

  it('Deep Sea, Sonnet with measurements: 12.29 px entering, 19.61 diving', () => {
    const result = score('ds-sonnet-t2', DEEP_SEA);
    expect(result.fields.formation.score).toBe(0.688);
    expect(result.entry.entryPhaseVisibleOnly.cappedMeanPx).toBe(12.29);
    expect(result.dives.settledPhase.cappedMeanPx).toBe(19.61);
    expect(result.summary['same slot as truth']).toBe('0/26');
    expect(result.summary['same slot (nearest)']).toBe('3/26');
  });

  it('Deep Sea, Opus from the frames alone: 1.92 px, and every enemy one slot over', () => {
    const result = score('ds-opus-eyes2', DEEP_SEA);
    expect(result.entry.entryPhaseVisibleOnly.cappedMeanPx).toBe(1.92);
    expect(result.dives.settledPhase.cappedMeanPx).toBe(14.16);
    expect(result.summary['same slot as truth']).toBe('0/26');
    expect(result.summary['same slot (nearest)']).toBe('26/26');
  });

  it('Mirage, Opus with measurements: 0.67 px, 0 diving, 24 of 24 home', () => {
    const result = score('mi-opus-t1', MIRAGE);
    expect(result.entry.entryPhaseVisibleOnly.cappedMeanPx).toBe(0.67);
    expect(result.dives.settledPhase.cappedMeanPx).toBe(0);
    expect(result.summary['same slot as truth']).toBe('24/24');
  });

  it('Mirage from the frames alone: a crossing pair is wrong per lane and right as a pair', () => {
    const result = score('mi-opus-eyes1', MIRAGE);
    expect(result.entry.entryPhaseVisibleOnly.cappedMeanPx).toBe(0.96);
    const lanes = result.paths.filter((row) => row.truePath === 'entry-drop');
    const pairs = result.pairs.filter((row) => row.truePath === 'entry-drop');
    expect(lanes.length).toBeGreaterThan(0);
    expect(pairs.length).toBeGreaterThan(0);
    for (const row of lanes) expect(row.byOnset.mean).toBeGreaterThan(18);
    for (const row of pairs) expect(row.meanPx).toBeLessThan(3.1);
  });
});
