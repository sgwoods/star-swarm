import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseScoreArgs } from '../../scripts/derive-score.js';
import { insideRepo, parseDeriveArgs, replyFromFile, totalsOf } from '../../scripts/derive.js';
import { parseStream } from '../../scripts/derive/model.js';
import { clipHash, FOOTAGE, findFootage } from '../../scripts/derive/footage.js';
import { REPO_ROOT, useTempDirs } from './helpers/derive.js';

/** The two commands' arguments (`scripts/derive.ts`, `scripts/derive-score.ts`). */

const temp = useTempDirs();

describe('npm run derive', () => {
  it('needs the footage and the stage, and defaults to an Opus-class model', () => {
    expect(() => parseDeriveArgs([])).toThrow(/--footage and --stage/);
    const options = parseDeriveArgs(['--footage', 'docs/media/m4-forge.gif', '--stage', 'reef-1']);
    expect(options.model).toBe('opus');
    expect(options.maxRepairs).toBe(3);
    expect(options.fullGate).toBe(true);
    expect(options.answers).toEqual([]);
  });

  it('takes recorded replies in order, and the rest of its knobs', () => {
    const options = parseDeriveArgs([
      '--footage',
      'f',
      '--stage',
      's',
      '--answer',
      'a.md',
      '--answer',
      'b.json',
      '--model',
      'sonnet',
      '--max-repairs',
      '1',
      '--no-full-gate',
      '--no-score',
    ]);
    expect(options.answers).toEqual(['a.md', 'b.json']);
    expect(options.model).toBe('sonnet');
    expect(options.maxRepairs).toBe(1);
    expect(options.fullGate).toBe(false);
    expect(options.score).toBe(false);
    expect(() => parseDeriveArgs(['--frobnicate'])).toThrow(/unknown option/);
  });

  it('wraps a bare answer object as a reply, and keeps a reply as it is', () => {
    const dir = temp('derive-reply');
    writeFileSync(join(dir, 'a.json'), '{"aliens": {}}');
    writeFileSync(join(dir, 'b.md'), 'text\n```json\n{}\n```');
    expect(replyFromFile(join(dir, 'a.json'))).toBe('```json\n{"aliens": {}}\n```');
    expect(replyFromFile(join(dir, 'b.md'))).toBe('text\n```json\n{}\n```');
  });

  it('adds tokens over rounds, and counts a resumed session’s cost once', () => {
    const empty = parseStream('');
    const round = (sessionId: string, costUsd: number, outputTokens: number) => ({
      ...empty,
      sessionId,
      costUsd,
      usage: { ...empty.usage, outputTokens },
    });
    const totals = totalsOf(
      [round('a', 4.16, 83_296), round('a', 4.42, 7_495), round('b', 1, 10)],
      [1018, 60, 5],
    );
    expect(totals.outputTokens).toBe(90_801);
    expect(totals.costUsd).toBe(5.42);
    expect(totals.modelSeconds).toBe(1083);
  });

  it('refuses a kit inside the repository', () => {
    expect(insideRepo(REPO_ROOT, join(REPO_ROOT, '.scratch', 'kit'))).toBe(true);
    expect(insideRepo(REPO_ROOT, temp('derive-outside'))).toBe(false);
  });

  it.each(FOOTAGE.map((entry) => [entry.clip, entry] as const))(
    'holds the entry for %s to the clip its frames were measured on',
    (clip, entry) => {
      expect(clipHash(join(REPO_ROOT, clip))).toBe(entry.sha256);
    },
  );

  it('knows the committed footage, and says which when asked for another', () => {
    expect(findFootage('docs/media/m4-forge.gif', 'reef-1').variant).toBe('deep-sea');
    expect(() => findFootage('docs/media/x.gif', 'reef-1')).toThrow(/m4-forge\.gif/);
  });
});

describe('npm run derive:score', () => {
  it('takes a run directory, or an answer with its footage', () => {
    expect(parseScoreArgs(['.scratch/derive/run']).target).toBe('.scratch/derive/run');
    const options = parseScoreArgs(['--footage', 'f', '--stage', 's', 'a.json', '--out', 'o']);
    expect(options).toEqual({ target: 'a.json', footage: 'f', stage: 's', out: 'o' });
    expect(() => parseScoreArgs([])).toThrow(/usage/);
  });
});
