/**
 * Derive one stage of a game from footage: `docs/ARCHITECTURE.md` §4.8.
 *
 *     npm run derive -- --footage docs/media/m4-forge.gif --stage reef-1
 *     npm run derive -- --footage docs/media/m4-forge.gif --stage reef-1 --answer reply.md
 *
 * Builds the kit for the stage outside the repository, runs the deriving model in
 * it through the Claude Code CLI under your own login, and puts every answer
 * through the assembler, the validation gate, a self-flight against the model's
 * own measurements and the unobservable-fields check, sending the findings back
 * until it passes or the repair rounds run out. Then it scores the result against
 * the true pack. Everything lands in `.scratch/derive/`.
 *
 * With `--answer` no model runs: each file is the reply for one round, in order,
 * which replays a recorded run through the same checks. Nothing in CI runs this
 * command; the tests drive `deriveLoop` with recorded replies.
 */

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

import { findFootage, type StageFootage } from './derive/footage.js';
import { buildKit } from './derive/kit.js';
import {
  auditTranscript,
  type ModelOptions,
  parseStream,
  type Round,
  runRound,
} from './derive/model.js';
import { type Ask, deriveLoop, type LoopResult } from './derive/pipeline.js';
import { summaryTable } from './derive/score.js';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const SCRATCH = join(REPO_ROOT, '.scratch', 'derive');

export interface DeriveOptions {
  readonly footage: string;
  readonly stage: string;
  readonly model: string;
  readonly effort: string | undefined;
  readonly maxRepairs: number;
  readonly answers: readonly string[];
  readonly out: string | undefined;
  readonly kit: string | undefined;
  readonly claude: string;
  readonly timeoutMinutes: number;
  readonly maxBudgetUsd: number | undefined;
  readonly fullGate: boolean;
  readonly score: boolean;
}

export const USAGE = `usage: npm run derive -- --footage <clip> --stage <id> [options]

  --footage <clip>        a committed clip, as scripts/derive/footage.ts lists them
  --stage <id>            the stage in it to derive
  --model <name>          the deriving model (default opus)
  --effort <level>        the CLI's effort level for the model
  --max-repairs <n>       repair rounds after the first answer (default 3)
  --answer <file>         replay a recorded reply instead of running a model;
                          repeat it for later rounds
  --out <dir>             where the run is written (default .scratch/derive/<stage>-<time>)
  --kit <dir>             where the kit is built (default a new directory in the
                          system temp directory; it must be outside the repository)
  --claude <path>         the Claude Code CLI to run (default claude)
  --timeout <minutes>     how long one round may run (default 90)
  --max-budget-usd <n>    a spending cap for each round, passed to the CLI
  --no-full-gate          skip npm run validate-packs between rounds
  --no-score              do not score the result against the true pack

The model runs under your own Claude Code login; nothing here holds a key.`;

function number(flag: string, value: string | undefined, min: number): number {
  const parsed = Number(value);
  if (value === undefined || !Number.isFinite(parsed) || parsed < min) {
    throw new Error(`${flag} needs a number of at least ${String(min)}, got ${String(value)}`);
  }
  return parsed;
}

export function parseDeriveArgs(argv: readonly string[]): DeriveOptions {
  let footage: string | undefined;
  let stage: string | undefined;
  let model = 'opus';
  let effort: string | undefined;
  let maxRepairs = 3;
  const answers: string[] = [];
  let out: string | undefined;
  let kit: string | undefined;
  let claude = 'claude';
  let timeoutMinutes = 90;
  let maxBudgetUsd: number | undefined;
  let fullGate = true;
  let score = true;
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    const take = (): string => {
      if (value === undefined || value.startsWith('--'))
        throw new Error(`${String(flag)} needs a value`);
      i += 1;
      return value;
    };
    switch (flag) {
      case '--footage':
        footage = take();
        break;
      case '--stage':
        stage = take();
        break;
      case '--model':
        model = take();
        break;
      case '--effort':
        effort = take();
        break;
      case '--max-repairs':
        maxRepairs = Math.floor(number(flag, take(), 0));
        break;
      case '--answer':
        answers.push(take());
        break;
      case '--out':
        out = take();
        break;
      case '--kit':
        kit = take();
        break;
      case '--claude':
        claude = take();
        break;
      case '--timeout':
        timeoutMinutes = number(flag, take(), 1);
        break;
      case '--max-budget-usd':
        maxBudgetUsd = number(flag, take(), 0);
        break;
      case '--no-full-gate':
        fullGate = false;
        break;
      case '--no-score':
        score = false;
        break;
      default:
        throw new Error(`unknown option ${String(flag)}\n\n${USAGE}`);
    }
  }
  if (footage === undefined || stage === undefined) {
    throw new Error(`--footage and --stage are both required\n\n${USAGE}`);
  }
  return {
    footage,
    stage,
    model,
    effort,
    maxRepairs,
    answers,
    out,
    kit,
    claude,
    timeoutMinutes,
    maxBudgetUsd,
    fullGate,
    score,
  };
}

/** A recorded reply: a model's text, or a bare answer object, which is wrapped as one. */
export function replyFromFile(path: string): string {
  const text = readFileSync(path, 'utf8');
  try {
    JSON.parse(text);
    return `\`\`\`json\n${text.trim()}\n\`\`\``;
  } catch {
    return text;
  }
}

/** Whether a directory is inside the repository, where the model would be handed its git state. */
export function insideRepo(repoRoot: string, dir: string): boolean {
  const rel = relative(realpathSync(repoRoot), dir);
  return rel === '' || (!rel.startsWith('..') && !rel.startsWith('/'));
}

function stamp(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(now.getFullYear())}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

export interface Totals {
  inputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  finalContextTokens: number;
  costUsd: number;
  modelSeconds: number;
  turns: number;
}

/**
 * A run's totals over its rounds. Tokens, turns and time are per round and add
 * up. Cost does not: a resumed round reports the cost of the whole session so far
 * (measured: a one-turn repair reported its predecessor's cost plus its own), so
 * a session's cost is the largest any of its rounds reports.
 */
export function totalsOf(rounds: readonly Round[], seconds: readonly number[]): Totals {
  const bySession = new Map<string, number>();
  rounds.forEach((round, index) => {
    const session = round.sessionId ?? `round-${String(index)}`;
    bySession.set(session, Math.max(bySession.get(session) ?? 0, round.costUsd ?? 0));
  });
  return {
    inputTokens: rounds.reduce((s, r) => s + r.usage.inputTokens, 0),
    cacheCreationTokens: rounds.reduce((s, r) => s + r.usage.cacheCreationTokens, 0),
    cacheReadTokens: rounds.reduce((s, r) => s + r.usage.cacheReadTokens, 0),
    outputTokens: rounds.reduce((s, r) => s + r.usage.outputTokens, 0),
    finalContextTokens: rounds.at(-1)?.finalContextTokens ?? 0,
    costUsd: Number([...bySession.values()].reduce((s, x) => s + x, 0).toFixed(4)),
    modelSeconds: Number(seconds.reduce((s, x) => s + x, 0).toFixed(1)),
    turns: rounds.reduce((s, r) => s + (r.turns ?? 0), 0),
  };
}

/** The run's report, for a reader. */
export function runReport(
  footage: StageFootage,
  options: DeriveOptions,
  result: LoopResult,
  totals: Totals | undefined,
  wallSeconds: number,
  audit: ReturnType<typeof auditTranscript> | undefined,
): string {
  const lines = [
    `# Derivation of ${footage.stage} from ${footage.clip}`,
    '',
    `- Status: **${result.status}** after ${String(result.rounds.length)} round(s); scored round: ${String(result.scoredRound ?? 'none')}`,
    `- Model: ${options.answers.length > 0 ? `replayed from ${String(options.answers.length)} recorded reply(ies)` : options.model}`,
    `- Wall time: ${(wallSeconds / 60).toFixed(1)} min`,
  ];
  if (totals !== undefined) {
    lines.push(
      `- Tokens: ${String(totals.inputTokens)} input, ${String(totals.cacheCreationTokens)} cache write, ${String(totals.cacheReadTokens)} cache read, ${String(totals.outputTokens)} output; final context ${String(totals.finalContextTokens)}`,
      `- Cost the CLI reports: $${totals.costUsd.toFixed(2)}; model time ${(totals.modelSeconds / 60).toFixed(1)} min over ${String(totals.turns)} turns`,
    );
  }
  lines.push(
    '',
    '## Rounds',
    '',
    '| Round | Loads | Gate (quick/full) | Self-flight mean/max px, misses/points | Priors missing | Passed |',
    '| ----- | ----- | ----------------- | -------------------------------------- | -------------- | ------ |',
  );
  for (const round of result.rounds) {
    const sf = round.selfFlight;
    lines.push(
      `| ${String(round.round)} | ${round.loads ? 'yes' : 'no'} | ${String(round.gate.quick ?? '-')}/${String(round.gate.full ?? '-')} | ${sf === undefined ? '-' : sf.checked ? `${String(sf.meanPx)}/${String(sf.maxPx)}, ${String(sf.misses)}/${String(sf.points)}` : 'no measurements'} | ${String(round.priorsMissing ?? '-')} | ${round.passed ? 'yes' : 'no'} |`,
    );
  }
  if (result.score !== undefined) {
    lines.push('', '## Score against the true pack', '', summaryTable(result.score.summary));
  }
  if (result.lastCheck?.priorsReport !== undefined) {
    lines.push(
      '',
      '## Values the footage cannot settle (last round)',
      '',
      result.lastCheck.priorsReport,
    );
  }
  if (audit !== undefined) {
    lines.push(
      '',
      '## What the model touched',
      '',
      `- Tool calls: ${JSON.stringify(audit.toolCalls)}; refused by the CLI: ${String(audit.denials)}`,
      `- Distinct files read: ${String(audit.distinctReads)}, of them frames: ${String(audit.framesViewed)}`,
      `- Reads outside the kit: ${audit.readsOutsideKit.length === 0 ? 'none' : audit.readsOutsideKit.join(', ')}`,
      `- Paths outside the kit in commands: ${audit.commandPathsOutsideKit.length === 0 ? 'none' : audit.commandPathsOutsideKit.join(', ')}`,
      `- Commands that look like image decoding: ${String(audit.imageDecoding.length)}; starting with cd: ${String(audit.startsWithCd.length)}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

async function main(): Promise<void> {
  const options = parseDeriveArgs(process.argv.slice(2));
  const footage = findFootage(options.footage, options.stage);
  const started = process.hrtime.bigint();
  const runDir = resolve(options.out ?? join(SCRATCH, `${footage.stage}-${stamp(new Date())}`));
  mkdirSync(runDir, { recursive: true });
  const replay = options.answers.length > 0;

  let kitDir = '<no kit: replayed>';
  if (!replay) {
    const base = options.kit ?? join(mkdtempSync(join(tmpdir(), 'star-swarm-derive-')), 'kit');
    mkdirSync(base, { recursive: true });
    kitDir = realpathSync(base);
    if (insideRepo(REPO_ROOT, kitDir)) {
      throw new Error(
        `the kit must be outside the repository, or the model is handed its git state: ${kitDir}`,
      );
    }
    const kit = await buildKit(REPO_ROOT, footage, kitDir);
    console.log(
      `kit      ${kitDir} (${String(kit.frames)} frames, ${String(kit.files)} files, no leaks)`,
    );
  }

  const modelOptions: ModelOptions = {
    model: options.model,
    claude: options.claude,
    effort: options.effort,
    maxBudgetUsd: options.maxBudgetUsd,
    timeoutMinutes: options.timeoutMinutes,
  };
  const rounds: Round[] = [];
  const seconds: number[] = [];
  const ask: Ask = async (round, prompt, sessionId) => {
    if (replay) {
      const file = options.answers[round];
      if (file === undefined) throw new Error(`no recorded reply for round ${String(round)}`);
      console.log(`round ${String(round)}  replaying ${file}`);
      return { text: replyFromFile(file), record: { replayed: file } };
    }
    console.log(
      `round ${String(round)}  ${sessionId === undefined ? 'asking' : 'repairing'} ${options.model} …`,
    );
    const transcript = join(runDir, `round-${String(round)}`, 'transcript.jsonl');
    const result = await runRound(kitDir, prompt, modelOptions, transcript, sessionId);
    rounds.push(result);
    seconds.push(result.wallSeconds);
    if (!result.ok) {
      writeFileSync(join(runDir, `round-${String(round)}`, 'stderr.txt'), result.stderr);
    }
    return {
      text: result.text,
      sessionId: result.sessionId,
      failed: result.ok
        ? undefined
        : `${String(result.error)}: ${result.stderr.trim().slice(0, 400)}`,
      record: {
        sessionId: result.sessionId,
        ok: result.ok,
        error: result.error,
        usage: result.usage,
        finalContextTokens: result.finalContextTokens,
        costUsd: result.costUsd,
        durationMs: result.durationMs,
        wallSeconds: Number(result.wallSeconds.toFixed(1)),
        turns: result.turns,
        models: result.models,
        toolCalls: result.toolCalls.length,
        denials: result.denials.length,
      },
    };
  };

  const result = await deriveLoop(
    {
      repoRoot: REPO_ROOT,
      footage,
      kitDir,
      runDir,
      maxRepairs: replay
        ? Math.min(options.maxRepairs, options.answers.length - 1)
        : options.maxRepairs,
      fullGate: options.fullGate,
      score: options.score,
    },
    ask,
    (line) => console.log(line),
  );
  const wallSeconds = Number(process.hrtime.bigint() - started) / 1e9;
  const totals = replay ? undefined : totalsOf(rounds, seconds);
  const audit = replay ? undefined : auditTranscript(rounds, kitDir);
  if (result.score !== undefined) {
    writeFileSync(join(runDir, 'score.json'), `${JSON.stringify(result.score, null, 2)}\n`);
  }
  writeFileSync(
    join(runDir, 'run.json'),
    `${JSON.stringify(
      {
        footage: { clip: footage.clip, stage: footage.stage },
        options: { ...options, answers: options.answers },
        kitDir,
        status: result.status,
        failure: result.failure,
        scoredRound: result.scoredRound,
        wallSeconds: Number(wallSeconds.toFixed(1)),
        totals,
        audit,
        rounds: result.rounds,
      },
      null,
      2,
    )}\n`,
  );
  const report = runReport(footage, options, result, totals, wallSeconds, audit);
  writeFileSync(join(runDir, 'report.md'), report);
  console.log('');
  console.log(report);
  console.log(`run      ${relative(REPO_ROOT, runDir)}`);
  if (result.status !== 'passed') process.exitCode = 1;
}

/** Read a recorded run's transcripts back, for a report written after the fact. */
export function roundsFromTranscripts(paths: readonly string[]): Round[] {
  return paths.map((path) => parseStream(readFileSync(path, 'utf8')));
}

if (process.argv[1]?.endsWith('derive.ts') === true) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
