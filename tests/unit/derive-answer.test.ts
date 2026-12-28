import { describe, expect, it } from 'vitest';

import { lastJsonBlock, parseAnswer, readAnswer } from '../../scripts/derive/answer.js';
import { recordedRaw, replyOf } from './helpers/derive.js';

/**
 * Reading a deriving model's reply (`scripts/derive/answer.ts`). The answer is the
 * last fenced json block, because a model that shows its working writes several.
 */

describe('reading an answer out of a reply', () => {
  it('takes the last json block, not the first', () => {
    const text = '```json\n{"a": 1}\n```\nthen\n```json\n{"a": 2}\n```\n';
    expect(lastJsonBlock(text)).toBe('{"a": 2}');
  });

  it('reads every recorded answer', () => {
    const read = readAnswer(replyOf(recordedRaw('ds-opus-t1')));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(Object.keys(read.answer.aliens).sort()).toEqual(['green', 'pink', 'purple']);
    expect(read.answer.stage.waves).toHaveLength(4);
  });

  it('says why when there is no block, bad JSON, or the wrong shape', () => {
    const none = readAnswer('no answer here');
    expect(none.ok === false && none.problem).toMatch(/no fenced/);
    const bad = readAnswer('```json\n{ nope\n```');
    expect(bad.ok === false && bad.problem).toMatch(/not valid JSON/);
    const shape = parseAnswer({ aliens: {}, formation: {}, stage: { waves: [] } });
    expect(shape.ok === false && shape.problem).toMatch(/stage\.waves/);
  });

  it('holds a prior to the three bases the task sheet names', () => {
    const raw = {
      ...recordedRaw('ds-opus-t1'),
      priors: [{ field: 'x', basis: 'guess', why: 'y' }],
    };
    const read = parseAnswer(raw);
    expect(read.ok === false && read.problem).toMatch(/priors\.0\.basis/);
  });
});
