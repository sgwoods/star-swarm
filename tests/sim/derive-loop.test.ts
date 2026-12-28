import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseAnswer } from '../../scripts/derive/answer.js';
import {
  assemble,
  DERIVED_STAGE,
  DERIVED_VARIANT,
  writeTree,
} from '../../scripts/derive/assemble.js';
import { flyStage, variantIn } from '../../scripts/derive/flight.js';
import { forbiddenTokens, tokenPattern } from '../../scripts/derive/kit.js';
import { type Ask, deriveLoop } from '../../scripts/derive/pipeline.js';
import { fieldAt, selfFlight } from '../../scripts/derive/self-flight.js';
import { DEEP_SEA, recordedRaw, REPO_ROOT, replyOf, useTempDirs } from '../unit/helpers/derive.js';

/**
 * The model-in-the-loop core (`scripts/derive/pipeline.ts`), driven by recorded
 * replies instead of a model: the scouts' first Deep Sea answer, which the gate
 * failed, and then the true stage written as an answer, with measurements read
 * off its own flight and every unobservable value marked. Nothing here calls a
 * model, which is what keeps it in CI.
 */

const temp = useTempDirs();

const TIME_BASE = { step0Frame: 1, stepsPerFrame: 6 };

/** The loop runs `npm run validate-packs` once, as a child process. */
const TIMEOUT = 120_000;

/**
 * An answer's own points, read off its own flight every fourth kit frame, as the
 * task sheet asks for them: one entering enemy of each wave in flight, and one
 * enemy at home. What a perfect pair of eyes would measure.
 */
function withMeasurements(raw: Record<string, unknown>): Record<string, unknown> {
  const read = parseAnswer(raw);
  if (!read.ok) throw new Error(read.problem);
  const tree = join(temp('derive-measure'), 'tree');
  writeTree(REPO_ROOT, assemble(REPO_ROOT, DEEP_SEA, read.answer), tree);
  const flight = flyStage(variantIn(tree, DERIVED_VARIANT), DERIVED_STAGE, {
    steps: 1500,
    armed: false,
  });
  const measurements = [];
  for (let frame = 2; frame <= 200; frame += 4) {
    const step = (frame - TIME_BASE.step0Frame) * TIME_BASE.stepsPerFrame;
    const field = fieldAt(flight.frames, step).filter(
      (snap) => snap.x > -16 && snap.x < 224 && snap.y > -16 && snap.y < 288,
    );
    const entering = new Map<number, (typeof field)[number]>();
    for (const snap of field) {
      if (snap.state === 'entering' && !entering.has(snap.wave)) entering.set(snap.wave, snap);
    }
    const home = field.find((snap) => snap.state === 'home');
    for (const snap of [...entering.values(), ...(home === undefined ? [] : [home])]) {
      measurements.push({ frame, colour: snap.alien, x: snap.x, y: snap.y });
    }
  }
  return { ...raw, timeBase: TIME_BASE, measurements };
}

const PRIORS = [
  'formation.captiveSlots',
  'stage.waves[*].spacing',
  'stage.waves[*].at',
  'stage.waves[*].slots[].home',
].map((field) => ({ field, basis: 'prior', why: 'the footage cannot settle it' }));

describe('the self-flight', () => {
  const measured = withMeasurements(recordedRaw('ds-oracle'));

  function flown(raw: Record<string, unknown>): ReturnType<typeof selfFlight> {
    const read = parseAnswer(raw);
    if (!read.ok) throw new Error(read.problem);
    const tree = join(temp('derive-self'), 'tree');
    writeTree(REPO_ROOT, assemble(REPO_ROOT, DEEP_SEA, read.answer), tree);
    const flight = flyStage(variantIn(tree, DERIVED_VARIANT), DERIVED_STAGE, {
      steps: 1500,
      armed: false,
    });
    return selfFlight(flight, DEEP_SEA, read.answer);
  }

  it('passes an answer through its own points', () => {
    const report = flown(measured);
    expect(report.checked).toBe(true);
    expect(report.points).toBeGreaterThan(60);
    expect(report.meanPx).toBe(0);
    expect(report.passed).toBe(true);
  });

  it('fails one whose stage does not reproduce them, and names the worst points', () => {
    const stage = measured['stage'] as { waves: Record<string, unknown>[] };
    const late = stage.waves.map((wave, index) =>
      index === 1 ? { ...wave, at: Number(wave['at']) + 60 } : wave,
    );
    const report = flown({ ...measured, stage: { ...stage, waves: late } });
    expect(report.passed).toBe(false);
    expect(report.misses).toBeGreaterThan(0);
    expect(report.worst[0]?.px).toBeGreaterThan(8);
  });
});

describe('the loop', () => {
  it(
    'sends the gate back, accepts the repair, and scores it',
    async () => {
      const replies = [
        replyOf(recordedRaw('ds-opus-eyes-r0')),
        replyOf({ ...withMeasurements(recordedRaw('ds-oracle')), priors: PRIORS }),
      ];
      const prompts: string[] = [];
      const ask: Ask = (round, prompt) => {
        prompts.push(prompt);
        return Promise.resolve({ text: replies[round] ?? '', sessionId: 'recorded' });
      };
      const runDir = temp('derive-loop');
      const result = await deriveLoop(
        {
          repoRoot: REPO_ROOT,
          footage: DEEP_SEA,
          kitDir: '/KIT',
          runDir,
          maxRepairs: 2,
          fullGate: true,
          score: true,
        },
        ask,
      );
      expect(result.status).toBe('passed');
      expect(result.rounds.map((round) => round.passed)).toEqual([false, true]);
      expect(result.rounds[1]?.gate).toEqual({ quick: true, full: true });
      expect(prompts[0]).toContain('/KIT/TASK.md');
      expect(prompts[1]).toMatch(/purple #1 strays to \(249\.0, 33\.0\)/);
      expect(prompts[1]).toMatch(
        /could not run: the answer gives no `timeBase` and `measurements`/,
      );
      expect(prompts[1]).toMatch(/does not list them in `priors`/);
      expect(result.scoredRound).toBe(1);
      expect(result.score?.entry.entryPhaseVisibleOnly.cappedMeanPx).toBe(0);

      const tokens = forbiddenTokens(REPO_ROOT, DEEP_SEA);
      for (const prompt of prompts) {
        for (const token of tokens) expect(tokenPattern(token).test(prompt), token).toBe(false);
      }
    },
    TIMEOUT,
  );

  it('stops when the model round fails, and keeps what it has', async () => {
    const ask: Ask = () => Promise.resolve({ text: '', failed: 'error_max_turns' });
    const result = await deriveLoop(
      {
        repoRoot: REPO_ROOT,
        footage: DEEP_SEA,
        kitDir: '/KIT',
        runDir: temp('derive-fail'),
        maxRepairs: 3,
        fullGate: false,
        score: true,
      },
      ask,
    );
    expect(result.status).toBe('model-failed');
    expect(result.failure).toBe('error_max_turns');
    expect(result.rounds).toEqual([]);
  });
});
