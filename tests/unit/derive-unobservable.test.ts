import { describe, expect, it } from 'vitest';

import type { Prior } from '../../scripts/derive/answer.js';
import {
  appliesSpacing,
  coverage,
  namesWave,
  offScreenSteps,
  priorsFeedback,
  taskSection,
  UNOBSERVABLE_CLASSES,
  unobservableInstances,
  unobservableReport,
} from '../../scripts/derive/unobservable.js';
import { classicPack } from '../helpers/rules.js';
import { recorded } from './helpers/derive.js';

/** The paths an answer's waves may name: the base pack's and its own. */
function pathsOf(answer: ReturnType<typeof recorded>): Map<string, unknown> {
  return new Map<string, unknown>([...classicPack().paths, ...Object.entries(answer.paths)]);
}

/**
 * The fields footage cannot settle (`scripts/derive/unobservable.ts`): which ones
 * an answer states, whether its `priors` mark them, and what the model is told
 * when they do not.
 */

describe('which values footage cannot settle', () => {
  it('knows a wave never applies spacing only when no launch follows a gap', () => {
    expect(appliesSpacing([{}])).toBe(false);
    expect(appliesSpacing([{}, {}])).toBe(false);
    expect(appliesSpacing([{}, { trailing: true }])).toBe(true);
    expect(appliesSpacing([{}, {}, {}])).toBe(true);
  });

  it('counts the steps an entry spends wholly off screen', () => {
    const paths = classicPack().paths;
    const row = paths.get('entry-long-row');
    expect(offScreenSteps(row, [false])).toBeGreaterThanOrEqual(1);
    expect(offScreenSteps({ id: 'x', segments: [] }, [false])).toBeUndefined();
  });

  it('reads a wave named singly, by list, by range or for all', () => {
    for (const field of [
      'stage.waves[3].spacing',
      'stage.waves.3.spacing',
      'stage.waves[*].spacing',
      'stage.waves[i].spacing',
      'stage.waves[1-3].spacing',
      'stage.waves[0,3].spacing',
    ]) {
      expect(namesWave(field, 3, /spacing/), field).toBe(true);
    }
    expect(namesWave('stage.waves[13].spacing', 3, /spacing/)).toBe(false);
    expect(namesWave('stage.waves[3].at', 3, /spacing/)).toBe(false);
  });

  it('finds the scouts’ four in a recorded answer', () => {
    const answer = recorded('ds-opus-eyes2');
    const instances = unobservableInstances(answer, pathsOf(answer), 6);
    const classes = new Set(instances.map((each) => each.class));
    expect(classes.has('captive-slots')).toBe(true);
    expect(classes.has('lone-pair-spacing')).toBe(true);
    expect(classes.has('off-screen-start')).toBe(true);
    expect(instances.find((each) => each.class === 'lone-pair-spacing')?.field).toBe(
      'stage.waves[3].spacing',
    );
  });
});

describe('the priors check', () => {
  const answer = recorded('ds-opus-eyes2');
  const instances = unobservableInstances(answer, pathsOf(answer), 6);

  it('sends back every value not marked, by its field', () => {
    const text = priorsFeedback(coverage(instances, [])) ?? '';
    for (const instance of instances) expect(text).toContain(`\`${instance.field}\``);
  });

  it('is satisfied when each is marked, and reports the basis', () => {
    const priors: Prior[] = instances.map((each) => ({
      field: each.field,
      basis: 'prior',
      why: 'no capture is shown',
    }));
    const covered = coverage(instances, priors);
    expect(priorsFeedback(covered)).toBeUndefined();
    const report = unobservableReport(covered, false);
    expect(report).toContain('| yes | prior |');
    expect(report).toMatch(/Crossing pairs were not looked for/);
  });

  it('asks for all four classes in the task sheet', () => {
    const text = taskSection();
    expect(UNOBSERVABLE_CLASSES).toHaveLength(4);
    expect(text).toMatch(/formation\.captiveSlots/);
    expect(text).toMatch(/stage\.waves\[i\]\.spacing/);
    expect(text).toMatch(/stage\.waves\[i\]\.at/);
    expect(text).toMatch(/stage\.waves\[i\]\.slots\[\]\.home/);
  });
});
