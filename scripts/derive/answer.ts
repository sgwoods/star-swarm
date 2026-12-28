/**
 * What a deriving model hands back, and how it is read out of its reply.
 *
 * The shape is the scouts' (`TASK.md` in their kits) plus three blocks the pipeline
 * checks: `timeBase` and `measurements`, which the self-flight compares the
 * assembled stage with, and `priors`, which the unobservable-fields check reads.
 * All three are optional in the type so that an answer recorded before they
 * existed still assembles and scores. The checks then report each one missing,
 * rather than the reader refusing the answer.
 *
 * Only the envelope is checked here. The formation, the paths and the waves are
 * the engine's own documents, so `./assemble.ts` validates them against
 * `src/content/schema.ts` and reports failures in the engine's own words.
 */

import { z } from 'zod';

const finite = z.number().refine(Number.isFinite, 'must be a finite number');

export const BASES = ['observed', 'inferred', 'prior'] as const;
export type Basis = (typeof BASES)[number];

export const answerAlienSchema = z.looseObject({
  role: z.string().min(1),
  hp: z.number().int().positive(),
  hitColours: z.array(z.string()).default([]),
  scoreBase: z.number().int().nonnegative(),
  basis: z.unknown().optional(),
});

export const priorSchema = z.looseObject({
  /** Which value, as a path into the answer: `formation.captiveSlots`, `stage.waves[3].spacing`. */
  field: z.string().min(1),
  basis: z.enum(BASES),
  value: z.unknown().optional(),
  why: z.string().min(1),
  /** What footage or source would settle it. */
  wouldSettle: z.string().optional(),
});

export type Prior = z.infer<typeof priorSchema>;

export const measurementSchema = z.looseObject({
  /** The kit frame index: 34 for `frames/v034.png`. */
  frame: z.number().int().nonnegative(),
  /** A colour key from the task sheet. */
  colour: z.string().min(1),
  /** The enemy's anchor, the top-left of its sprite cell, in logical pixels. */
  x: finite,
  y: finite,
});

export type Measurement = z.infer<typeof measurementSchema>;

export const timeBaseSchema = z.looseObject({
  /** The kit frame on which simulation step 0 of the stage falls; fractional is allowed. */
  step0Frame: finite,
  /** Simulation steps per video frame. */
  stepsPerFrame: z.number().positive(),
});

export type TimeBase = z.infer<typeof timeBaseSchema>;

export const answerSchema = z.looseObject({
  aliens: z.record(z.string().min(1), answerAlienSchema),
  formationId: z.string().min(1).optional(),
  formation: z.looseObject({}),
  paths: z.record(z.string(), z.looseObject({})).default({}),
  stage: z.looseObject({ waves: z.array(z.looseObject({})).min(1) }),
  basis: z.unknown().optional(),
  timeBase: timeBaseSchema.optional(),
  measurements: z.array(measurementSchema).optional(),
  priors: z.array(priorSchema).optional(),
});

export type Answer = z.infer<typeof answerSchema>;

export type ReadAnswer =
  | { readonly ok: true; readonly answer: Answer; readonly raw: unknown }
  | { readonly ok: false; readonly problem: string };

/** The last fenced `json` block in a reply, which is where the task sheet asks for the answer. */
export function lastJsonBlock(text: string): string | undefined {
  const blocks = [...text.matchAll(/```json[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```/gi)];
  return blocks.at(-1)?.[1];
}

/** Read an answer out of a model's final reply. */
export function readAnswer(text: string): ReadAnswer {
  const block = lastJsonBlock(text);
  if (block === undefined) {
    return {
      ok: false,
      problem: 'the reply has no fenced ```json block, which is where the answer goes',
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(block);
  } catch (error) {
    return { ok: false, problem: `the last \`\`\`json block is not valid JSON: ${String(error)}` };
  }
  return parseAnswer(raw);
}

/** Check an already-parsed answer, for one recorded as a file. */
export function parseAnswer(raw: unknown): ReadAnswer {
  const parsed = answerSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 8)
      .map((issue) => `${issue.path.join('.') || '(top level)'}: ${issue.message}`)
      .join('; ');
    return {
      ok: false,
      problem: `the answer does not have the shape the task sheet asks for: ${issues}`,
    };
  }
  return { ok: true, answer: parsed.data, raw };
}
