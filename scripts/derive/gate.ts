/**
 * The validation gate, run on a derived tree, and its failures put into words a
 * model can act on.
 *
 * Two runs of the same checks:
 *
 * - {@link quickGate} runs in this process: the loader's schema and reference
 *   passes, the variant pass, and `checkStructure` from `scripts/playability.ts`,
 *   which is the `entry` and `dive` half of the playability pass and needs no
 *   pilot. It takes well under a second, so a pack that does not load, or whose
 *   entry strays past the off-screen margin, goes back to the model without
 *   waiting for anything flown.
 * - {@link fullGate} is `scripts/validate-packs.ts` itself, run on the tree's roots
 *   exactly as `npm run validate-packs` runs on the repository's. It is the real
 *   gate, and the pipeline accepts nothing that has not passed it.
 *
 * Both report through `formatContentErrors`, so a model reads one dialect.
 */

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { type ContentError, formatContentErrors } from '../../src/content/errors.js';
import { listPackDirs, readPackSource, readVariantSources } from '../../src/content/fs.js';
import { loadPack, type LoadedPack } from '../../src/content/loader.js';
import { loadVariants } from '../../src/content/variants.js';
import { asContentErrors, checkStructure } from '../playability.js';
import { treeRoots } from './assemble.js';

export interface GateResult {
  readonly passed: boolean;
  /** One line per problem, as the validator prints them. */
  readonly problems: readonly string[];
  /** What the run printed, for the record. */
  readonly output: string;
  readonly seconds: number;
}

/** The loader, the variant pass and the structural playability checks, in this process. */
export function quickGate(treeDir: string): GateResult {
  const started = process.hrtime.bigint();
  const roots = treeRoots(treeDir);
  const errors: ContentError[] = [];
  const packs = new Map<string, LoadedPack>();
  for (const dir of listPackDirs(roots.packs)) {
    const { source, errors: readErrors } = readPackSource(dir);
    if (source === undefined) {
      errors.push(...readErrors);
      continue;
    }
    const result = loadPack(source);
    if (!result.ok) errors.push(...result.errors);
    else packs.set(result.pack.id, result.pack);
  }
  if (errors.length === 0) {
    const { sources, errors: variantErrors } = readVariantSources(roots.variants);
    errors.push(...variantErrors);
    const loaded = loadVariants(sources, packs);
    if (!loaded.ok) errors.push(...loaded.errors);
    else
      for (const variant of loaded.variants)
        errors.push(...asContentErrors(checkStructure(variant)));
  }
  const problems = formatContentErrors(errors);
  return {
    passed: problems.length === 0,
    problems,
    output: problems.join('\n'),
    seconds: Number(process.hrtime.bigint() - started) / 1e9,
  };
}

/** The lines `scripts/validate-packs.ts` prints under its problem count. */
export function parseGateOutput(output: string): string[] {
  const lines = output.split('\n');
  const start = lines.findIndex((line) => /^validate-packs: \d+ problem\(s\):/.test(line));
  if (start < 0) return [];
  return lines
    .slice(start + 1)
    .filter((line) => line.startsWith('  '))
    .map((line) => line.slice(2));
}

/** `npm run validate-packs` on the tree's roots, as a child process. */
export function fullGate(repoRoot: string, treeDir: string): GateResult {
  const started = process.hrtime.bigint();
  const roots = treeRoots(treeDir);
  const run = spawnSync(
    join(repoRoot, 'node_modules', '.bin', 'tsx'),
    [join(repoRoot, 'scripts', 'validate-packs.ts'), roots.packs, roots.variants, roots.shelf],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const output = `${run.stdout}${run.stderr}`;
  const problems = parseGateOutput(output);
  const passed = run.status === 0;
  return {
    passed,
    problems:
      passed || problems.length > 0
        ? problems
        : [`the validator exited with ${String(run.status)} and printed no problem lines`],
    output,
    seconds: Number(process.hrtime.bigint() - started) / 1e9,
  };
}

/**
 * The gate's findings as a section of a repair message. The lines are the
 * validator's own, which is what the scouts sent by hand and what one round fixed
 * every time.
 */
export function gateFeedback(result: GateResult, which: 'quick' | 'full'): string | undefined {
  if (result.passed) return undefined;
  const head =
    which === 'quick'
      ? 'The pack your answer assembles into does not pass the loader and the entry and dive checks of the validation gate:'
      : 'The pack your answer assembles into fails the validation gate (`npm run validate-packs`):';
  const lines = result.problems.slice(0, 40);
  if (result.problems.length > 40)
    lines.push(`… and ${String(result.problems.length - 40)} more lines`);
  return [
    head,
    '',
    '```',
    ...lines,
    '```',
    '',
    'In these messages your pack is `derived`, your stage is `derived-1`, aliens are named by your colour keys, and `supplied-dive-N` is one of the supplied dive paths.',
  ].join('\n');
}
