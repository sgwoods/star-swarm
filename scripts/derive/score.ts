/**
 * The scoring harness: a derived stage measured against the true one. It is the
 * standing benchmark the scouts built by hand (`fieldscore.py`, `fly.ts`,
 * `pathcmp.py`, `paircmp.py`), generalised over any footage entry, with their
 * three later measures kept: nearest-slot identity, mirror-free path comparison
 * and pair-level path comparison.
 *
 * The rules are the scouts', fixed before any answer was scored:
 *
 * - **Aliens**: role, hp and `score.base` of each enemy colour, exact. A colour
 *   the answer does not give scores nothing, even though the assembler supplied it
 *   from the truth so the stage could fly.
 * - **Formation**: slot count, role and count per row, axis counts, and rest
 *   positions matched by role (Hungarian) to within 2 px.
 * - **Waves**: makeup; `at` (full credit within 12 steps, half within 30);
 *   `spacing` (2 and 5); the mirror and trailing sequences, exact; the entry
 *   path's start (8 px and 24 px). The **observable** score leaves out the spacing
 *   of a true wave that never applies it, which no footage can show.
 * - **Trajectories**: both stages flown with no input on one seed, enemies
 *   matched by type each step, 64 px for an unmatched one. The headline is the
 *   visible-only entry error, with dives held off. The dive phase is flown with
 *   them armed.
 * - **Paths**: each true entry path against the derived wave's, sampled into the
 *   true slots its enemies take, aligned on launch and on first being on screen,
 *   and flown mirrored too, because a path authored as the truth's reflection with
 *   its flags inverted flies the same lanes.
 * - **Pairs**: a mirrored pair's two lanes against the derived pair's, taking the
 *   better assignment each step, because a pair whose crossing lanes are read as
 *   swapping sides flies the same two curves.
 */

import { createFormation, slotPosition } from '../../src/sim/formation.js';
import { compilePath, samplePath } from '../../src/sim/paths.js';
import type { Formation, MovementPath, Rules, Stage, Wave } from '../../src/content/schema.js';
import type { ResolvedVariant } from '../../src/content/variants.js';
import type { Answer } from './answer.js';
import type { Correspondence } from './assemble.js';
import { canonicalColour, type StageFootage } from './footage.js';
import {
  CAP,
  compareFlights,
  DIVE_STEPS,
  ENTRY_STEPS,
  type FlightComparison,
  flyStage,
  hungarian,
  onScreen,
} from './flight.js';
import { appliesSpacing } from './unobservable.js';

const round = (value: number, places = 2): number => Number(value.toFixed(places));

/* -------------------------------------------------------------------------- */
/* Fields                                                                      */
/* -------------------------------------------------------------------------- */

export interface AlienScore {
  readonly role: boolean;
  readonly hp: boolean;
  readonly scoreBase: boolean;
  readonly derived: { role: string; hp: number; scoreBase: number } | undefined;
  readonly true: { role: string; hp: number; scoreBase: number };
}

/** Rest positions of a formation's slots: the engine's own, at step 0. */
export function restSlots(
  formation: Formation,
  rules: Rules,
): { x: number; y: number; role: string }[] {
  const state = createFormation(formation, rules, 'normal');
  return formation.slots.map((slot, index) => ({
    ...slotPosition(state, rules, index),
    role: slot.role,
  }));
}

function rowsOf(
  slots: readonly { y: number; role: string }[],
): { y: number; roles: string[]; n: number }[] {
  const byY = new Map<number, string[]>();
  for (const slot of slots) {
    const y = round(slot.y, 1);
    byY.set(y, [...(byY.get(y) ?? []), slot.role]);
  }
  return [...byY.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([y, roles]) => ({ y, roles: [...new Set(roles)].sort(), n: roles.length }));
}

export interface WaveScore {
  readonly index: number;
  readonly missing?: true;
  readonly makeupExact?: boolean;
  readonly at?: readonly [number, number];
  readonly atAbsErr?: number;
  readonly atScore?: number;
  readonly spacing?: readonly [number, number];
  readonly spacingScore?: number;
  /** Whether the true wave ever applies `spacing`. */
  readonly spacingObservable?: boolean;
  readonly mirrorExact?: boolean;
  readonly mirrorInverse?: boolean;
  readonly trailingExact?: boolean;
  readonly entryPath?: readonly [string | undefined, string | undefined];
  readonly pathStartErrPx?: number | null;
  readonly pathStartScore?: number;
}

export interface FieldScore {
  readonly aliens: {
    readonly fields: Readonly<Record<string, AlienScore>>;
    readonly typesExact: boolean;
    readonly score: number;
    readonly of: number;
  };
  readonly formation: {
    readonly slotCount: { true: number; derived: number; exact: boolean };
    readonly rowsMatched: number;
    readonly rows: number;
    readonly axes: { columns: [number, number]; rows: [number, number] };
    readonly slotPositions: {
      matchedSameRole: number;
      meanErrPx: number | null;
      maxErrPx: number | null;
      within2px: number;
      within4px: number;
      of: number;
    };
    readonly captiveSlots: { true: number; derived: number };
    readonly score: number;
  };
  readonly waves: {
    readonly count: readonly [number, number];
    readonly perWave: readonly WaveScore[];
    /** The scouts' score as fixed before any answer. */
    readonly score: number;
    /** The same, less the spacing of true waves that never apply it. */
    readonly observableScore: number;
    readonly atMeanAbsErr: number | null;
  };
}

interface Side {
  readonly variant: ResolvedVariant;
  readonly stage: Stage;
  readonly formation: Formation;
}

function sideOf(variant: ResolvedVariant, stageId: string): Side {
  const stage = variant.registry.stages.get(stageId);
  if (stage === undefined) throw new Error(`${variant.id} has no stage ${stageId}`);
  const formation = variant.registry.formations.get(stage.formation);
  if (formation === undefined) throw new Error(`${stageId} names no formation ${stage.formation}`);
  return { variant, stage, formation };
}

function slotAlien(slot: Wave['slots'][number], rename: (id: string) => string): string {
  return rename(slot.alien);
}

/** Field-by-field score: aliens from the answer, formation and waves from the two packs. */
export function scoreFields(
  truth: Side,
  derived: Side,
  correspondence: Correspondence,
  footage: StageFootage,
  answer: Answer,
): FieldScore {
  // --- aliens
  const fields: Record<string, AlienScore> = {};
  const given = new Map(
    Object.entries(answer.aliens).map(([key, alien]) => [canonicalColour(footage, key), alien]),
  );
  for (const [colour, trueId] of Object.entries(footage.colours)) {
    const t = truth.variant.registry.aliens.get(trueId);
    if (t === undefined) throw new Error(`the true pack has no alien ${trueId}`);
    const d = given.get(colour);
    fields[colour] = {
      role: d?.role === t.role,
      hp: d?.hp === t.hp,
      scoreBase: d?.scoreBase === t.score.base,
      derived: d === undefined ? undefined : { role: d.role, hp: d.hp, scoreBase: d.scoreBase },
      true: { role: t.role, hp: t.hp, scoreBase: t.score.base },
    };
  }
  const alienScore = Object.values(fields).reduce(
    (sum, each) => sum + Number(each.role) + Number(each.hp) + Number(each.scoreBase),
    0,
  );

  // --- formation
  const tp = restSlots(truth.formation, truth.variant.rules);
  const dp = restSlots(derived.formation, derived.variant.rules);
  const trows = rowsOf(tp);
  const drows = rowsOf(dp);
  const rowsMatched = trows.filter((row, index) => {
    const other = drows[index];
    return other !== undefined && other.n === row.n && other.roles.join() === row.roles.join();
  }).length;
  const axis = (formation: Formation, key: 'row' | 'column'): number =>
    new Set(formation.slots.map((slot) => slot[key])).size;
  const n = Math.max(tp.length, dp.length);
  const cost = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      const a = tp[i];
      const b = dp[j];
      return a === undefined || b === undefined || a.role !== b.role
        ? CAP
        : Math.min(CAP, Math.hypot(a.x - b.x, a.y - b.y));
    }),
  );
  const assign = hungarian(cost);
  const errors: number[] = [];
  tp.forEach((a, i) => {
    const b = dp[assign[i] ?? -1];
    if (b !== undefined && b.role === a.role) errors.push(Math.hypot(a.x - b.x, a.y - b.y));
  });
  const within2 = errors.filter((e) => e <= 2).length;
  const within4 = errors.filter((e) => e <= 4).length;
  const columns: [number, number] = [
    axis(truth.formation, 'column'),
    axis(derived.formation, 'column'),
  ];
  const rows: [number, number] = [axis(truth.formation, 'row'), axis(derived.formation, 'row')];
  const formationScore = round(
    (Number(tp.length === dp.length) +
      rowsMatched / trows.length +
      (0.5 * Number(columns[0] === columns[1]) + 0.5 * Number(rows[0] === rows[1])) +
      within2 / tp.length) /
      4,
    3,
  );

  // --- waves
  const toTrue = (id: string): string => correspondence.aliens[id] ?? id;
  const tw = truth.stage.waves;
  const dw = derived.stage.waves;
  const perWave: WaveScore[] = tw.map((t, index) => {
    const d = dw[index];
    if (d === undefined) return { index, missing: true };
    const tm = t.slots.map((slot) => slot.alien).sort();
    const dm = d.slots.map((slot) => slotAlien(slot, toTrue)).sort();
    const atErr = Math.abs(d.at - t.at);
    const spacingErr = Math.abs(d.spacing - t.spacing);
    const tmir = t.slots.map((slot) => slot.mirror);
    const dmir = d.slots.map((slot) => slot.mirror);
    const tpath =
      t.entryPath === undefined ? undefined : truth.variant.registry.paths.get(t.entryPath);
    const dpath =
      d.entryPath === undefined ? undefined : derived.variant.registry.paths.get(d.entryPath);
    const startErr =
      tpath?.start !== undefined && dpath?.start !== undefined
        ? round(Math.hypot(dpath.start[0] - tpath.start[0], dpath.start[1] - tpath.start[1]), 1)
        : null;
    return {
      index,
      makeupExact: tm.join() === dm.join(),
      at: [t.at, d.at],
      atAbsErr: atErr,
      atScore: atErr <= 12 ? 1 : atErr <= 30 ? 0.5 : 0,
      spacing: [t.spacing, d.spacing],
      spacingScore: spacingErr <= 2 ? 1 : spacingErr <= 5 ? 0.5 : 0,
      spacingObservable: appliesSpacing(t.slots),
      mirrorExact: tmir.join() === dmir.join(),
      mirrorInverse: tmir.length === dmir.length && tmir.every((m, i) => m === !dmir[i]),
      trailingExact:
        t.slots.map((slot) => slot.trailing).join() === d.slots.map((slot) => slot.trailing).join(),
      entryPath: [t.entryPath, d.entryPath],
      pathStartErrPx: startErr,
      pathStartScore: startErr === null ? 0 : startErr <= 8 ? 1 : startErr <= 24 ? 0.5 : 0,
    };
  });
  const present = perWave.filter((wave) => wave.missing !== true);
  const parts = (observableOnly: boolean): number[] => [
    Number(tw.length === dw.length),
    ...present.map((w) => Number(w.makeupExact)),
    ...present.map((w) => w.atScore ?? 0),
    ...present
      .filter((w) => !observableOnly || w.spacingObservable === true)
      .map((w) => w.spacingScore ?? 0),
    ...present.map((w) => Number(w.mirrorExact)),
    ...present.map((w) => Number(w.trailingExact)),
    ...present.map((w) => w.pathStartScore ?? 0),
  ];
  const unobservableSpacings = tw.filter((wave) => !appliesSpacing(wave.slots)).length;
  const sum = (xs: number[]): number => xs.reduce((s, x) => s + x, 0);
  return {
    aliens: {
      fields,
      typesExact: [...given.keys()].sort().join() === Object.keys(footage.colours).sort().join(),
      score: alienScore,
      of: 3 * Object.keys(footage.colours).length,
    },
    formation: {
      slotCount: { true: tp.length, derived: dp.length, exact: tp.length === dp.length },
      rowsMatched,
      rows: trows.length,
      axes: { columns, rows },
      slotPositions: {
        matchedSameRole: errors.length,
        meanErrPx: errors.length > 0 ? round(sum(errors) / errors.length) : null,
        maxErrPx: errors.length > 0 ? round(Math.max(...errors)) : null,
        within2px: within2,
        within4px: within4,
        of: tp.length,
      },
      captiveSlots: {
        true: truth.formation.captiveSlots.length,
        derived: derived.formation.captiveSlots.length,
      },
      score: formationScore,
    },
    waves: {
      count: [tw.length, dw.length],
      perWave,
      score: round(sum(parts(false)) / (1 + 6 * tw.length), 3),
      observableScore: round(sum(parts(true)) / (1 + 6 * tw.length - unobservableSpacings), 3),
      atMeanAbsErr:
        present.length > 0
          ? round(sum(present.map((w) => w.atAbsErr ?? 0)) / present.length, 1)
          : null,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Paths and pairs                                                             */
/* -------------------------------------------------------------------------- */

type Lane = readonly (readonly [number, number])[];

/** A path flown into one slot, one sample per step, as the scouts' sampler printed it. */
export function lane(path: MovementPath, slot: readonly [number, number], mirror: boolean): Lane {
  const compiled = compilePath(path, { mirror, slot: [slot[0], slot[1]] });
  const out: [number, number][] = [];
  const last = Math.min(2000, Math.ceil(compiled.totalFrames));
  for (let frame = 0; frame <= last; frame += 1) {
    const sample = samplePath(compiled, frame);
    out.push([sample.x, sample.y]);
  }
  return out;
}

function onsetOf(points: Lane): number {
  const index = points.findIndex(([x, y]) => onScreen({ x, y }));
  return index < 0 ? 0 : index;
}

function laneDistance(a: Lane, b: Lane, shift = 0): { mean: number; max: number } {
  const d: number[] = [];
  for (let i = 0; i < a.length; i += 1) {
    const p = a[i];
    const q = b[i + shift];
    if (p === undefined || q === undefined) continue;
    d.push(Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  if (d.length === 0) return { mean: CAP, max: CAP };
  return { mean: round(d.reduce((s, x) => s + x, 0) / d.length), max: round(Math.max(...d)) };
}

export interface PathRow {
  readonly wave: number;
  readonly truePath: string;
  readonly derivedPath: string | undefined;
  readonly slot: readonly [number, number];
  readonly derivedMirrored: boolean;
  readonly byLaunch: { mean: number; max: number };
  readonly onsetShift: number;
  readonly byOnset: { mean: number; max: number };
}

export interface PairRow {
  readonly wave: number;
  readonly truePath: string;
  readonly slot: readonly [number, number];
  readonly meanPx: number;
  readonly maxPx: number;
}

/** Up to four of a wave's true slots, spread across the formation. */
function slotsForPath(
  truthHomes: readonly { x: number; y: number; wave: number }[],
  waves: readonly number[],
): [number, number][] {
  const seen = new Map<string, [number, number]>();
  for (const home of truthHomes) {
    if (!waves.includes(home.wave)) continue;
    const at: [number, number] = [Math.round(home.x), Math.round(home.y)];
    seen.set(at.join(), at);
  }
  const all = [...seen.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (all.length <= 4) return all;
  return [0, 1, 2, 3].map((k) => all[Math.round((k * (all.length - 1)) / 3)] as [number, number]);
}

/** Each true entry path against the derived wave's, mirror-free, and each mirrored pair pair-level. */
export function scorePaths(
  truth: Side,
  derived: Side,
  truthHomes: readonly { x: number; y: number; wave: number }[],
): { rows: PathRow[]; pairs: PairRow[] } {
  const rows: PathRow[] = [];
  const pairs: PairRow[] = [];
  const firstWave = new Map<string, number>();
  truth.stage.waves.forEach((wave, index) => {
    if (wave.entryPath !== undefined && !firstWave.has(wave.entryPath))
      firstWave.set(wave.entryPath, index);
  });
  for (const [trueId, index] of firstWave) {
    const truePath = truth.variant.registry.paths.get(trueId);
    const derivedWave = derived.stage.waves[index];
    const derivedId = derivedWave?.entryPath;
    const derivedPath =
      derivedId === undefined ? undefined : derived.variant.registry.paths.get(derivedId);
    if (truePath === undefined || derivedPath === undefined) continue;
    const usingWaves = truth.stage.waves
      .map((wave, i) => (wave.entryPath === trueId ? i : -1))
      .filter((i) => i >= 0);
    const slots = slotsForPath(truthHomes, usingWaves);
    for (const slot of slots) {
      const t = lane(truePath, slot, false);
      let best: PathRow | undefined;
      for (const mirrored of [false, true]) {
        const d = lane(derivedPath, slot, mirrored);
        const shift = onsetOf(d) - onsetOf(t);
        const row: PathRow = {
          wave: index,
          truePath: trueId,
          derivedPath: derivedId,
          slot,
          derivedMirrored: mirrored,
          byLaunch: laneDistance(t, d),
          onsetShift: shift,
          byOnset: laneDistance(t, d, shift),
        };
        if (best === undefined || row.byOnset.mean < best.byOnset.mean) best = row;
      }
      if (best !== undefined) rows.push(best);
    }

    const wave = truth.stage.waves[index];
    const mirroredPairs = wave !== undefined && wave.slots.some((slot) => slot.mirror);
    if (!mirroredPairs) continue;
    for (const slot of slots) {
      const twin: [number, number] = [208 - slot[0], slot[1]];
      const T = [lane(truePath, slot, false), lane(truePath, twin, true)] as const;
      let best: { mean: number; max: number } | undefined;
      for (const D of [
        [lane(derivedPath, slot, false), lane(derivedPath, twin, true)],
        [lane(derivedPath, twin, false), lane(derivedPath, slot, true)],
      ] as const) {
        const shift = onsetOf(D[0]) - onsetOf(T[0]);
        const d: number[] = [];
        for (let i = 0; i < T[0].length; i += 1) {
          const t0 = T[0][i];
          const t1 = T[1][i];
          const d0 = D[0][i + shift];
          const d1 = D[1][i + shift];
          if (t0 === undefined || t1 === undefined || d0 === undefined || d1 === undefined)
            continue;
          const dist = (p: readonly [number, number], q: readonly [number, number]): number =>
            Math.hypot(p[0] - q[0], p[1] - q[1]);
          d.push(Math.min(dist(t0, d0) + dist(t1, d1), dist(t0, d1) + dist(t1, d0)) / 2);
        }
        const result =
          d.length === 0
            ? { mean: CAP, max: CAP }
            : { mean: round(d.reduce((s, x) => s + x, 0) / d.length), max: round(Math.max(...d)) };
        if (best === undefined || result.mean < best.mean) best = result;
      }
      if (best !== undefined)
        pairs.push({ wave: index, truePath: trueId, slot, meanPx: best.mean, maxPx: best.max });
    }
  }
  return { rows, pairs };
}

/* -------------------------------------------------------------------------- */
/* The whole score                                                             */
/* -------------------------------------------------------------------------- */

export interface Score {
  readonly truth: { variant: string; stage: string };
  readonly fields: FieldScore;
  readonly entry: FlightComparison;
  readonly dives: FlightComparison;
  readonly paths: readonly PathRow[];
  readonly pairs: readonly PairRow[];
  readonly summary: Readonly<Record<string, unknown>>;
}

/** Score a derived variant's stage against the true variant's. */
export function scoreDerivation(
  truthVariant: ResolvedVariant,
  derivedVariant: ResolvedVariant,
  correspondence: Correspondence,
  footage: StageFootage,
  answer: Answer,
): Score {
  const truth = sideOf(truthVariant, correspondence.truthStage);
  const derived = sideOf(derivedVariant, correspondence.derivedStage);
  const fields = scoreFields(truth, derived, correspondence, footage, answer);
  const alienOf = (id: string): string => correspondence.aliens[id] ?? id;
  const fly = (
    variant: ResolvedVariant,
    stage: string,
    steps: number,
    armed: boolean,
    rename?: (id: string) => string,
  ) =>
    flyStage(
      variant,
      stage,
      rename === undefined ? { steps, armed } : { steps, armed, alienOf: rename },
    );
  const trueEntry = fly(truthVariant, correspondence.truthStage, ENTRY_STEPS, false);
  const entry = compareFlights(
    trueEntry,
    fly(derivedVariant, correspondence.derivedStage, ENTRY_STEPS, false, alienOf),
    ENTRY_STEPS,
    false,
  );
  const dives = compareFlights(
    fly(truthVariant, correspondence.truthStage, DIVE_STEPS, true),
    fly(derivedVariant, correspondence.derivedStage, DIVE_STEPS, true, alienOf),
    DIVE_STEPS,
    true,
  );
  const { rows, pairs } = scorePaths(truth, derived, trueEntry.homes);

  const onsetErrors = Object.entries(dives.visibleOnset.true).map(([wave, step]) =>
    Math.abs((dives.visibleOnset.derived[Number(wave)] ?? 1e6) - step),
  );
  const byPath = new Map<string, number[]>();
  for (const row of rows)
    byPath.set(row.truePath, [...(byPath.get(row.truePath) ?? []), row.byOnset.mean]);
  const pairByPath = new Map<string, number[]>();
  for (const pair of pairs)
    pairByPath.set(pair.truePath, [...(pairByPath.get(pair.truePath) ?? []), pair.meanPx]);
  const range = (xs: number[]): string =>
    `${Math.min(...xs).toFixed(2)}-${Math.max(...xs).toFixed(2)}`;
  const waves = fields.waves.perWave.filter((wave) => wave.missing !== true);
  const sameSlot = entry.finalIdentityByWave.reduce((s, w) => s + w.sameSlot, 0);
  const sameNearest = entry.finalIdentityByWave.reduce((s, w) => s + w.sameSlotNearest, 0);

  const summary = {
    aliens: `${String(fields.aliens.score)}/${String(fields.aliens.of)}`,
    formation: fields.formation.score,
    'slots@2px': `${String(fields.formation.slotPositions.within2px)}/${String(fields.formation.slotPositions.of)}`,
    'slotCount d/t': [fields.formation.slotCount.derived, fields.formation.slotCount.true],
    'captive d/t': [fields.formation.captiveSlots.derived, fields.formation.captiveSlots.true],
    'waves(as fixed)': fields.waves.score,
    'waves(observable)': fields.waves.observableScore,
    makeup: waves.map((wave) => wave.makeupExact),
    'at d/t': waves.map((wave) => wave.at),
    'at |err| mean/max': `${String(fields.waves.atMeanAbsErr)}/${String(Math.max(0, ...waves.map((w) => w.atAbsErr ?? 0)))}`,
    'onset |err| per wave': onsetErrors,
    'spacing d/t': waves.map((wave) => wave.spacing),
    'same slot as truth': `${String(sameSlot)}/${String(entry.trueEnemies)}`,
    'same slot (nearest)': `${String(sameNearest)}/${String(entry.trueEnemies)}`,
    'enemies d/t': [entry.derivedEnemies, entry.trueEnemies],
    'paths onset-aligned px (mirror-free)': Object.fromEntries(
      [...byPath].map(([id, xs]) => [id, range(xs)]),
    ),
    'pairs px': Object.fromEntries([...pairByPath].map(([id, xs]) => [id, range(xs)])),
    'entry px visible': entry.entryPhaseVisibleOnly.cappedMeanPx,
    'entry px all (capped)': entry.entryPhase.cappedMeanPx,
    'per-wave in-flight px': entry.perWaveEntry.map((wave) => wave.cappedMeanPx),
    'dive phase px': dives.settledPhase.cappedMeanPx,
    'settle step d/t': [entry.derivedSettledStep, entry.trueSettledStep],
  };
  return {
    truth: { variant: correspondence.truthVariant, stage: correspondence.truthStage },
    fields,
    entry,
    dives,
    paths: rows,
    pairs,
    summary,
  };
}

/** The summary as a two-column Markdown table. */
export function summaryTable(summary: Readonly<Record<string, unknown>>): string {
  const lines = ['| Measure | Value |', '| ------- | ----- |'];
  for (const [key, value] of Object.entries(summary)) {
    const text =
      typeof value === 'string' || typeof value === 'number'
        ? String(value)
        : JSON.stringify(value);
    lines.push(`| ${key} | ${text.replace(/\|/g, '\\|')} |`);
  }
  return lines.join('\n');
}
