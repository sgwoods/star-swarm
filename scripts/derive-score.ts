/**
 * Score a derived stage against the true one: `docs/ARCHITECTURE.md` §4.8.
 *
 *     npm run derive:score -- .scratch/derive/reef-1-20261228-101500
 *     npm run derive:score -- --footage docs/media/m4-forge.gif --stage reef-1 answer.json
 *
 * Given a run directory, it scores the round the run scored (the last whose pack
 * loaded), re-assembled with the current code. Given an answer (a reply, or a bare
 * answer object) and the footage it answers, it scores that, which is how a
 * recorded answer becomes a benchmark entry. Either way it prints the summary and
 * writes `score.json` and `score.md`.
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';

import { readAnswer } from './derive/answer.js';
import { assemble, writeTree } from './derive/assemble.js';
import { findFootage, type StageFootage } from './derive/footage.js';
import { scoreTree } from './derive/pipeline.js';
import { type Score, summaryTable } from './derive/score.js';
import { replyFromFile } from './derive.js';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const SCRATCH = join(REPO_ROOT, '.scratch', 'derive-score');

export interface ScoreOptions {
  readonly target: string;
  readonly footage: string | undefined;
  readonly stage: string | undefined;
  readonly out: string | undefined;
}

export const USAGE = `usage: npm run derive:score -- <run directory>
       npm run derive:score -- --footage <clip> --stage <id> <answer file> [--out <dir>]

A run directory is what npm run derive wrote. An answer file is a model's reply
ending in a json block, or the bare answer object.`;

export function parseScoreArgs(argv: readonly string[]): ScoreOptions {
  let target: string | undefined;
  let footage: string | undefined;
  let stage: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const take = (): string => {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`${String(flag)} needs a value`);
      i += 1;
      return value;
    };
    if (flag === '--footage') footage = take();
    else if (flag === '--stage') stage = take();
    else if (flag === '--out') out = take();
    else if (flag !== undefined && !flag.startsWith('--') && target === undefined) target = flag;
    else throw new Error(`unknown option ${String(flag)}\n\n${USAGE}`);
  }
  if (target === undefined) throw new Error(USAGE);
  return { target, footage, stage, out };
}

interface Target {
  readonly footage: StageFootage;
  readonly reply: string;
  readonly out: string;
  readonly label: string;
}

function targetOf(options: ScoreOptions): Target {
  const path = resolve(options.target);
  if (!existsSync(path)) throw new Error(`no such file or directory: ${options.target}`);
  if (statSync(path).isDirectory()) {
    const run = JSON.parse(readFileSync(join(path, 'run.json'), 'utf8')) as {
      footage: { clip: string; stage: string };
      scoredRound?: number;
    };
    if (run.scoredRound === undefined)
      throw new Error(
        `${options.target}: no round of this run loaded, so there is nothing to score`,
      );
    return {
      footage: findFootage(run.footage.clip, run.footage.stage),
      reply: readFileSync(join(path, `round-${String(run.scoredRound)}`, 'reply.md'), 'utf8'),
      out: resolve(options.out ?? path),
      label: `${relative(REPO_ROOT, path)} round ${String(run.scoredRound)}`,
    };
  }
  if (options.footage === undefined || options.stage === undefined) {
    throw new Error(`scoring an answer file needs --footage and --stage\n\n${USAGE}`);
  }
  return {
    footage: findFootage(options.footage, options.stage),
    reply: replyFromFile(path),
    out: resolve(options.out ?? join(SCRATCH, basename(path, extname(path)))),
    label: relative(REPO_ROOT, path),
  };
}

/** Assemble a reply and score it. The tree is written under `out`. */
export function scoreReply(footage: StageFootage, reply: string, out: string): Score {
  const read = readAnswer(reply);
  if (!read.ok) throw new Error(`the answer could not be read: ${read.problem}`);
  const assembly = assemble(REPO_ROOT, footage, read.answer);
  const tree = join(out, 'score-tree');
  writeTree(REPO_ROOT, assembly, tree);
  return scoreTree(REPO_ROOT, footage, tree, assembly, read.answer);
}

function main(): void {
  const options = parseScoreArgs(process.argv.slice(2));
  const target = targetOf(options);
  mkdirSync(target.out, { recursive: true });
  const score = scoreReply(target.footage, target.reply, target.out);
  const table = summaryTable(score.summary);
  writeFileSync(join(target.out, 'score.json'), `${JSON.stringify(score, null, 2)}\n`);
  writeFileSync(
    join(target.out, 'score.md'),
    `# Score of ${target.label} against ${score.truth.variant} ${score.truth.stage}\n\n${table}\n`,
  );
  console.log(`${target.label} against ${score.truth.variant} ${score.truth.stage}\n`);
  console.log(table);
  console.log(`\nwritten  ${relative(REPO_ROOT, join(target.out, 'score.json'))}`);
}

if (process.argv[1]?.endsWith('derive-score.ts') === true) {
  try {
    main();
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
