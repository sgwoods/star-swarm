/**
 * The loop: ask, assemble, gate, fly, check the priors, and send every finding
 * back until the answer passes or the repair rounds run out. Then score.
 *
 * The model is reached only through an {@link Ask}, so the loop runs the same on
 * a recorded answer as on a live one. That is how the tests drive it, and how
 * `npm run derive -- --answer …` replays a run without a model.
 *
 * Nothing the model is sent comes from the true pack. The gate, the self-flight
 * and the priors check all read the derived tree and the answer alone, and the
 * score is computed after the last round, so it cannot steer a repair.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ResolvedVariant } from '../../src/content/variants.js';
import { type Answer, readAnswer } from './answer.js';
import { assemble, type Assembly, DERIVED_STAGE, DERIVED_VARIANT, writeTree } from './assemble.js';
import { type Flight, flyStage, loadVariants, variantIn } from './flight.js';
import type { StageFootage } from './footage.js';
import { fullGate, gateFeedback, type GateResult, quickGate } from './gate.js';
import { scoreDerivation, type Score } from './score.js';
import {
  selfFlight,
  selfFlightFeedback,
  type SelfFlightReport,
  stepsToFly,
} from './self-flight.js';
import { firstPrompt, repairPrompt } from './task.js';
import {
  type Coverage,
  coverage,
  priorsFeedback,
  unobservableInstances,
  unobservableReport,
} from './unobservable.js';

export interface Check {
  readonly read: ReturnType<typeof readAnswer>;
  readonly assembly: Assembly | undefined;
  readonly quick: GateResult | undefined;
  readonly full: GateResult | undefined;
  readonly self: SelfFlightReport | undefined;
  readonly priors: readonly Coverage[] | undefined;
  readonly priorsReport: string | undefined;
  /** Whether the derived variant loaded, so the round can be scored. */
  readonly loads: boolean;
  readonly passed: boolean;
  /** The findings, each a section of the repair message. Empty when it passed. */
  readonly sections: readonly string[];
}

export interface CheckOptions {
  /** Run `npm run validate-packs` on the tree, as well as the in-process gate. */
  readonly fullGate: boolean;
}

/** Check one reply: everything a repair round would be told. Writes the tree to `treeDir`. */
export function checkReply(
  repoRoot: string,
  footage: StageFootage,
  reply: string,
  treeDir: string,
  options: CheckOptions,
): Check {
  const read = readAnswer(reply);
  const none = {
    assembly: undefined,
    quick: undefined,
    full: undefined,
    self: undefined,
    priors: undefined,
    priorsReport: undefined,
    loads: false,
    passed: false,
  };
  if (!read.ok) {
    return {
      ...none,
      read,
      sections: [
        `Your reply could not be read as an answer: ${read.problem}`,
        'End your reply with one fenced ```json block holding the whole answer, in the shape TASK.md gives.',
      ],
    };
  }
  const answer = read.answer;
  const sections: string[] = [];
  const assembly = assemble(repoRoot, footage, answer);
  if (assembly.problems.length > 0) {
    sections.push(
      [
        'Assembling your answer into a pack found these problems:',
        ...assembly.problems.map((problem) => `- ${problem}`),
      ].join('\n'),
    );
  }
  writeTree(repoRoot, assembly, treeDir);

  const quick = quickGate(treeDir);
  const quickText = gateFeedback(quick, 'quick');
  if (quickText !== undefined) sections.push(quickText);
  let full: GateResult | undefined;
  if (quick.passed && options.fullGate) {
    full = fullGate(repoRoot, treeDir);
    const fullText = gateFeedback(full, 'full');
    if (fullText !== undefined) sections.push(fullText);
  }

  let variant: ResolvedVariant | undefined;
  try {
    variant = variantIn(treeDir, DERIVED_VARIANT);
  } catch {
    variant = undefined;
  }
  let flight: Flight | undefined;
  let self: SelfFlightReport | undefined;
  if (variant !== undefined) {
    try {
      flight = flyStage(variant, DERIVED_STAGE, { steps: stepsToFly(answer), armed: false });
      self = selfFlight(flight, footage, answer);
      const text = selfFlightFeedback(self);
      if (text !== undefined) sections.push(text);
    } catch (error) {
      sections.push(
        `Your stage could not be flown: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const paths = variant?.registry.paths ?? new Map<string, unknown>();
  const instances = unobservableInstances(answer, paths, footage.stepsPerFrame, flight);
  const priors = coverage(instances, answer.priors);
  const priorsText = priorsFeedback(priors);
  if (priorsText !== undefined) sections.push(priorsText);

  const gatePassed = quick.passed && (full?.passed ?? !options.fullGate);
  return {
    read,
    assembly,
    quick,
    full,
    self,
    priors,
    priorsReport: unobservableReport(priors, flight !== undefined),
    loads: variant !== undefined,
    passed:
      gatePassed && self?.passed === true && priorsText === undefined && sections.length === 0,
    sections,
  };
}

/** What one model round reports, whatever produced the reply. */
export interface Reply {
  readonly text: string;
  readonly sessionId?: string | undefined;
  /** Set when the round did not complete: the loop stops there. */
  readonly failed?: string | undefined;
  /** Anything to keep in the run record about the round: tokens, cost, time. */
  readonly record?: Readonly<Record<string, unknown>>;
}

/** Ask for one round: the first (no session) or a repair (resuming one). */
export type Ask = (round: number, prompt: string, sessionId: string | undefined) => Promise<Reply>;

export interface LoopOptions {
  readonly repoRoot: string;
  readonly footage: StageFootage;
  /** The kit directory, as the model is told it. */
  readonly kitDir: string;
  readonly runDir: string;
  readonly maxRepairs: number;
  readonly fullGate: boolean;
  readonly score: boolean;
}

export interface RoundRecord {
  readonly round: number;
  readonly prompt: string;
  readonly passed: boolean;
  readonly loads: boolean;
  readonly sections: number;
  readonly selfFlight:
    { checked: boolean; meanPx: number; maxPx: number; misses: number; points: number } | undefined;
  readonly gate: { quick: boolean | undefined; full: boolean | undefined };
  readonly priorsMissing: number | undefined;
  readonly reply: Readonly<Record<string, unknown>> | undefined;
}

export interface LoopResult {
  readonly status: 'passed' | 'unrepaired' | 'no-answer' | 'model-failed';
  /** Why the model's round did not complete, when it did not. */
  readonly failure: string | undefined;
  readonly rounds: readonly RoundRecord[];
  /** The round that was scored: the last one whose pack loaded. */
  readonly scoredRound: number | undefined;
  readonly answer: Answer | undefined;
  readonly score: Score | undefined;
  readonly lastCheck: Check | undefined;
}

function write(path: string, text: string): void {
  writeFileSync(path, text.endsWith('\n') ? text : `${text}\n`);
}

/** Record a check in a round's directory: the parsed answer, the gate output, the flight and the priors. */
export function writeCheck(dir: string, check: Check): void {
  mkdirSync(dir, { recursive: true });
  if (check.read.ok) write(join(dir, 'answer.json'), JSON.stringify(check.read.raw, null, 2));
  const gate = [
    `quick gate: ${check.quick === undefined ? 'not run' : check.quick.passed ? 'passed' : 'failed'}`,
    ...(check.quick?.problems ?? []),
    `full gate: ${check.full === undefined ? 'not run' : check.full.passed ? 'passed' : 'failed'}`,
    check.full?.output ?? '',
  ].join('\n');
  write(join(dir, 'gate.txt'), gate);
  if (check.self !== undefined)
    write(join(dir, 'self-flight.json'), JSON.stringify(check.self, null, 2));
  if (check.priorsReport !== undefined) write(join(dir, 'priors.md'), check.priorsReport);
  if (check.assembly !== undefined) {
    write(
      join(dir, 'assembly.json'),
      JSON.stringify({ problems: check.assembly.problems, notes: check.assembly.notes }, null, 2),
    );
  }
  write(join(dir, 'findings.md'), check.sections.join('\n\n') || 'none: the answer passed');
}

/** Score a derived tree against the footage's true stage. */
export function scoreTree(
  repoRoot: string,
  footage: StageFootage,
  treeDir: string,
  assembly: Assembly,
  answer: Answer,
): Score {
  const truth = loadVariants(join(repoRoot, 'packs'), join(repoRoot, 'variants')).find(
    (variant) => variant.id === footage.variant,
  );
  if (truth === undefined) throw new Error(`no variant ${footage.variant} in this repository`);
  const derived = variantIn(treeDir, DERIVED_VARIANT);
  return scoreDerivation(truth, derived, assembly.correspondence, footage, answer);
}

/** One line on how a round went, for the console. */
export function roundLine(record: RoundRecord): string {
  const sf = record.selfFlight;
  const flight =
    sf === undefined
      ? 'not flown'
      : sf.checked
        ? `self-flight ${String(sf.meanPx)} px mean, ${String(sf.misses)}/${String(sf.points)} points over 8 px`
        : 'self-flight: no measurements';
  const gate = `gate ${record.gate.quick === true ? (record.gate.full === false ? 'failed (full)' : 'passed') : record.gate.quick === false ? 'failed' : 'not run'}`;
  return `round ${String(record.round)}  ${record.passed ? 'PASSED' : 'not yet'}: ${gate}, ${flight}, ${String(record.priorsMissing ?? '?')} prior(s) missing`;
}

/** Run the loop to the end. */
export async function deriveLoop(
  options: LoopOptions,
  ask: Ask,
  log: (line: string) => void = () => undefined,
): Promise<LoopResult> {
  const rounds: RoundRecord[] = [];
  let prompt = firstPrompt(options.kitDir);
  let sessionId: string | undefined;
  let scored: { round: number; check: Check } | undefined;
  let lastCheck: Check | undefined;
  let status: LoopResult['status'] = 'unrepaired';
  let failure: string | undefined;

  for (let round = 0; round <= options.maxRepairs; round += 1) {
    const dir = join(options.runDir, `round-${String(round)}`);
    mkdirSync(dir, { recursive: true });
    write(join(dir, 'prompt.md'), prompt);
    const reply = await ask(round, prompt, sessionId);
    sessionId = reply.sessionId ?? sessionId;
    write(join(dir, 'reply.md'), reply.text);
    if (reply.failed !== undefined && reply.text.trim() === '') {
      status = 'model-failed';
      failure = reply.failed;
      log(`round ${String(round)}  the model's round failed: ${reply.failed}`);
      break;
    }
    const check = checkReply(options.repoRoot, options.footage, reply.text, join(dir, 'tree'), {
      fullGate: options.fullGate,
    });
    writeCheck(dir, check);
    lastCheck = check;
    if (check.loads) scored = { round, check };
    rounds.push({
      round,
      prompt,
      passed: check.passed,
      loads: check.loads,
      sections: check.sections.length,
      selfFlight:
        check.self === undefined
          ? undefined
          : {
              checked: check.self.checked,
              meanPx: check.self.meanPx,
              maxPx: check.self.maxPx,
              misses: check.self.misses,
              points: check.self.points,
            },
      gate: { quick: check.quick?.passed, full: check.full?.passed },
      priorsMissing: check.priors?.filter((each) => each.prior === undefined).length,
      reply: reply.record,
    });
    log(roundLine(rounds[rounds.length - 1] as RoundRecord));
    if (check.passed) {
      status = 'passed';
      break;
    }
    if (round === options.maxRepairs) break;
    prompt = repairPrompt(round, check.sections);
  }
  if (status !== 'model-failed' && scored === undefined && lastCheck?.read.ok !== true) {
    status = 'no-answer';
  }

  let score: Score | undefined;
  const answer = scored?.check.read.ok === true ? scored.check.read.answer : undefined;
  if (
    options.score &&
    scored !== undefined &&
    answer !== undefined &&
    scored.check.assembly !== undefined
  ) {
    score = scoreTree(
      options.repoRoot,
      options.footage,
      join(options.runDir, `round-${String(scored.round)}`, 'tree'),
      scored.check.assembly,
      answer,
    );
  }
  return { status, failure, rounds, scoredRound: scored?.round, answer, score, lastCheck };
}
