/**
 * The self-flight: the assembled stage, flown by the engine, held against the
 * positions the model itself measured in the footage.
 *
 * The path sampler in the kit lets a model check one path in isolation. It cannot
 * show what only the whole stage does: launch times quantised to the update round
 * robin, `spacing` between pairs, `toSlot` homing on a formation that is still
 * swaying, and which slot each enemy really takes. The self-flight flies all of
 * that and asks one question that needs no true pack: does the stage you wrote
 * pass through the points you measured, on your own time base? A large residual
 * means the answer does not say what its author saw, which is a failure a repair
 * round can fix.
 *
 * It flies the entry with the dives held off, so the points it can explain are
 * those of enemies entering and sitting in formation. The task sheet asks for
 * exactly those.
 */

import type { Answer, Measurement, TimeBase } from './answer.js';
import { canonicalColour, type StageFootage } from './footage.js';
import { CAP, ENTRY_STEPS, type Flight, type Snap, visibleOnset } from './flight.js';

export interface SelfFlightLimits {
  /** The mean residual above which the stage fails, in pixels. */
  readonly meanPx: number;
  /** A point further than this from every flown enemy of its colour is a miss. */
  readonly pointPx: number;
  /** The share of points that may miss before the stage fails. */
  readonly missShare: number;
}

/**
 * Generous on purpose. The scouts' Opus answers flew within 0.5–2.1 px of the
 * truth, and a point read by eye off a 2× frame is good to a pixel or two. So a
 * mean of 3 px and a miss at 8 px are met by an answer that says what its author
 * saw, and failed by one with a wave late, a lane on the wrong side or a path the
 * wrong shape.
 */
export const DEFAULT_LIMITS: SelfFlightLimits = { meanPx: 3, pointPx: 8, missShare: 0.1 };

export interface Residual {
  readonly frame: number;
  readonly colour: string;
  readonly measured: readonly [number, number];
  /** The simulation step the frame falls on, on the answer's own time base. */
  readonly step: number;
  /** The nearest flown enemy of that colour within a video frame either side. */
  readonly flown: { readonly x: number; readonly y: number; readonly step: number } | undefined;
  readonly px: number;
}

export interface SelfFlightReport {
  readonly checked: boolean;
  /** Why it was not checked, when it was not. */
  readonly reason?: string;
  readonly points: number;
  readonly meanPx: number;
  readonly maxPx: number;
  readonly misses: number;
  readonly passed: boolean;
  readonly limits: SelfFlightLimits;
  /** The worst points, worst first. */
  readonly worst: readonly Residual[];
  /** Mean residual per colour. */
  readonly byColour: Readonly<Record<string, { points: number; meanPx: number }>>;
  /** The first step each wave is on screen, and the kit frame that is on the answer's time base. */
  readonly onsets: readonly { wave: number; step: number; frame: number }[];
  readonly settledStep: number;
}

const round = (value: number, places = 2): number => Number(value.toFixed(places));

/** The enemy colour a measured colour names: itself, or the alien a damaged colour belongs to. */
function enemyColourOf(footage: StageFootage, answer: Answer, colour: string): string {
  const canonical = canonicalColour(footage, colour);
  if (footage.colours[canonical] !== undefined) return canonical;
  for (const [key, alien] of Object.entries(answer.aliens)) {
    if (alien.hitColours.some((hit) => canonicalColour(footage, hit) === canonical)) {
      return canonicalColour(footage, key);
    }
  }
  return canonical;
}

/** The field after `step` steps: the flight records the field after each step. */
export function fieldAt(frames: readonly (readonly Snap[])[], step: number): readonly Snap[] {
  return frames[Math.min(frames.length - 1, Math.max(0, step - 1))] ?? [];
}

/**
 * How far either side of a frame's step a point is looked for: one video frame,
 * because a screen recording drops and repeats frames (the platform notes tell the
 * model so), and a point one frame out is a recording artefact, not a wrong path.
 */
export function jitterSteps(timeBase: TimeBase): number {
  return Math.ceil(timeBase.stepsPerFrame);
}

/** The simulation step a kit frame falls on, on an answer's own time base. */
export function stepOfFrame(timeBase: TimeBase, frame: number): number {
  return Math.round((frame - timeBase.step0Frame) * timeBase.stepsPerFrame);
}

/** How many steps an entry flight must cover to explain every measured point. */
export function stepsToFly(answer: Answer): number {
  const { timeBase, measurements } = answer;
  if (timeBase === undefined || measurements === undefined || measurements.length === 0) {
    return ENTRY_STEPS;
  }
  const last = Math.max(...measurements.map((each) => stepOfFrame(timeBase, each.frame)));
  return Math.max(ENTRY_STEPS, last + jitterSteps(timeBase) + 1);
}

/**
 * Measure the answer's own points against the derived stage, flown with the dives
 * held off for at least {@link stepsToFly} steps.
 */
export function selfFlight(
  flight: Flight,
  footage: StageFootage,
  answer: Answer,
  limits: SelfFlightLimits = DEFAULT_LIMITS,
): SelfFlightReport {
  const empty = {
    points: 0,
    meanPx: 0,
    maxPx: 0,
    misses: 0,
    limits,
    worst: [],
    byColour: {},
    onsets: [],
    settledStep: -1,
  };
  const { timeBase, measurements } = answer;
  if (timeBase === undefined || measurements === undefined || measurements.length === 0) {
    const missing = [
      ...(timeBase === undefined ? ['`timeBase`'] : []),
      ...(measurements === undefined || measurements.length === 0 ? ['`measurements`'] : []),
    ].join(' and ');
    return {
      ...empty,
      checked: false,
      passed: false,
      reason: `the answer gives no ${missing}, so the stage could not be held against what you measured`,
    };
  }

  const stepOf = (measurement: Measurement): number => stepOfFrame(timeBase, measurement.frame);
  const window = jitterSteps(timeBase);

  const residuals: Residual[] = measurements.map((measurement) => {
    const step = stepOf(measurement);
    const colour = enemyColourOf(footage, answer, measurement.colour);
    let best: Residual['flown'];
    let bestPx = Infinity;
    for (let at = step - window; at <= step + window; at += 1) {
      if (at < 0) continue;
      for (const snap of fieldAt(flight.frames, at)) {
        if (snap.alien !== colour) continue;
        const px = Math.hypot(snap.x - measurement.x, snap.y - measurement.y);
        if (px < bestPx) {
          bestPx = px;
          best = { x: round(snap.x, 1), y: round(snap.y, 1), step: at };
        }
      }
    }
    return {
      frame: measurement.frame,
      colour: measurement.colour,
      measured: [measurement.x, measurement.y],
      step,
      flown: best,
      px: round(Math.min(CAP, bestPx)),
    };
  });

  const total = residuals.reduce((sum, each) => sum + each.px, 0);
  const meanPx = round(total / residuals.length);
  const misses = residuals.filter((each) => each.px > limits.pointPx).length;
  const byColour: Record<string, { points: number; meanPx: number }> = {};
  for (const each of residuals) {
    const entry = byColour[each.colour] ?? { points: 0, meanPx: 0 };
    entry.meanPx = (entry.meanPx * entry.points + each.px) / (entry.points + 1);
    entry.points += 1;
    byColour[each.colour] = entry;
  }
  for (const entry of Object.values(byColour)) entry.meanPx = round(entry.meanPx);
  const onsets = Object.entries(visibleOnset(flight)).map(([wave, step]) => ({
    wave: Number(wave),
    step: step + 1,
    frame: round(timeBase.step0Frame + (step + 1) / timeBase.stepsPerFrame, 1),
  }));

  return {
    checked: true,
    points: residuals.length,
    meanPx,
    maxPx: round(Math.max(...residuals.map((each) => each.px))),
    misses,
    passed: meanPx <= limits.meanPx && misses <= limits.missShare * residuals.length,
    limits,
    worst: [...residuals].sort((a, b) => b.px - a.px).slice(0, 12),
    byColour,
    onsets,
    settledStep: flight.settled,
  };
}

/** The self-flight's findings as a section of a repair message, or nothing when it passed. */
export function selfFlightFeedback(report: SelfFlightReport): string | undefined {
  if (report.passed) return undefined;
  if (!report.checked) {
    return [
      `The self-flight could not run: ${report.reason ?? 'no reason given'}.`,
      'Give `timeBase` (the kit frame of simulation step 0, and steps per video frame) and',
      '`measurements` (anchor positions you read off the frames, of enemies entering and',
      'sitting in formation) as the task sheet asks, so your stage can be flown against them.',
    ].join('\n');
  }
  const { limits } = report;
  const lines = [
    `Your stage, flown by the engine with the dives held off, does not pass through your own measurements on your own time base: the mean residual is ${String(report.meanPx)} px over ${String(report.points)} points (the limit is ${String(limits.meanPx)} px), and ${String(report.misses)} points are more than ${String(limits.pointPx)} px from every flown enemy of their colour (at most ${String(Math.floor(limits.missShare * report.points))} may be).`,
    '',
    'The worst points (kit frame, colour, what you measured → the nearest flown enemy of that colour within a video frame, at simulation step):',
    ...report.worst.map(
      (each) =>
        `- v${String(each.frame).padStart(3, '0')} ${each.colour} (${each.measured.join(', ')}) → ${
          each.flown === undefined
            ? 'no enemy of that colour on the field'
            : `(${String(each.flown.x)}, ${String(each.flown.y)}) at step ${String(each.flown.step)}`
        }: ${String(each.px)} px`,
    ),
    '',
    `Mean residual by colour: ${Object.entries(report.byColour)
      .map(([colour, entry]) => `${colour} ${String(entry.meanPx)} px (${String(entry.points)})`)
      .join(', ')}.`,
    `As flown, each wave is first on screen at: ${report.onsets
      .map(
        (each) =>
          `wave ${String(each.wave)} step ${String(each.step)} (≈ v${each.frame.toFixed(1)})`,
      )
      .join(', ')}.`,
    '',
    'A whole wave off by a similar amount usually means its `at`, its `spacing` or the time base; one lane off means a path or a `mirror`; enemies arriving at the wrong slots means `home` or slot order.',
  ];
  return lines.join('\n');
}
