/**
 * Flying one stage document headlessly and comparing two flights step by step: the
 * scouts' `fly.ts`, kept to the same seed, step counts and matching so that a
 * number here means what it meant in their reports.
 *
 * Both the self-flight (`./self-flight.ts`) and the scorer (`./score.ts`) fly
 * through this module, so the pipeline's own check and the benchmark see the
 * same simulation.
 */

import { join } from 'node:path';

import { listPackDirs, readPackSource, readVariantSources } from '../../src/content/fs.js';
import { loadPackOrThrow, type LoadedPack } from '../../src/content/loader.js';
import { resolveStageContent, type StageSource } from '../../src/content/stages.js';
import { loadVariantsOrThrow, type ResolvedVariant } from '../../src/content/variants.js';
import { createWorld, stepWorld } from '../../src/sim/world.js';

/** The seed every comparison flies on: the scouts' `derive-compare`. */
export const FLIGHT_SEED = 'derive-compare';

/** Steps flown with the dives held off, and with them armed. The scouts' 1,500 and 2,400. */
export const ENTRY_STEPS = 1500;
export const DIVE_STEPS = 2400;

/** An unmatched or wrong-type enemy costs this much, in pixels. */
export const CAP = 64;

/** Every variant under a tree's roots, resolved. */
export function loadVariants(packsRoot: string, variantsRoot: string): readonly ResolvedVariant[] {
  const packs = new Map<string, LoadedPack>();
  for (const dir of listPackDirs(packsRoot)) {
    const { source, errors } = readPackSource(dir);
    if (source === undefined) throw new Error(`${dir}: ${JSON.stringify(errors)}`);
    const pack = loadPackOrThrow(source);
    packs.set(pack.id, pack);
  }
  const { sources, errors } = readVariantSources(variantsRoot);
  if (errors.length > 0) throw new Error(`${variantsRoot}: ${JSON.stringify(errors)}`);
  return loadVariantsOrThrow(sources, packs);
}

/** One variant from a directory holding `packs/` and `variants/`. */
export function variantIn(root: string, id: string): ResolvedVariant {
  const variant = loadVariants(join(root, 'packs'), join(root, 'variants')).find(
    (each) => each.id === id,
  );
  if (variant === undefined) throw new Error(`no variant ${id} under ${root}`);
  return variant;
}

export interface Snap {
  /** The enemy's id in its stage: launch order within a wave, waves in order. */
  readonly id: number;
  readonly alien: string;
  readonly x: number;
  readonly y: number;
  readonly state: string;
  readonly wave: number;
}

export interface Home {
  readonly alien: string;
  readonly x: number;
  readonly y: number;
  readonly wave: number;
  readonly id: number;
}

export interface Flight {
  /** Every live enemy after each step: `frames[s]` is the field after step `s + 1`. */
  readonly frames: readonly (readonly Snap[])[];
  /** The step on which `formation-settled` was raised, or -1. */
  readonly settled: number;
  /** Every enemy at the end, in id order. */
  readonly homes: readonly Home[];
  readonly total: number;
}

/**
 * Fly one stage of a variant with no input.
 *
 * With `armed` false the dives are held off on either side of every step, as
 * `tests/sim/forged-pack.test.ts` does, so what is flown is the entry choreography
 * alone. `alienOf` renames an alien id, so that a derived flight can be compared
 * with a true one by the true ids.
 */
export function flyStage(
  variant: ResolvedVariant,
  stageId: string,
  options: {
    readonly steps: number;
    readonly armed: boolean;
    readonly seed?: string;
    readonly alienOf?: (id: string) => string;
  },
): Flight {
  const stage = variant.registry.stages.get(stageId);
  if (stage === undefined) throw new Error(`${variant.id} has no stage ${stageId}`);
  const content = resolveStageContent(variant.registry, stage);
  if (content === undefined) throw new Error(`${stageId} resolves no formation`);
  const source: StageSource = { stageFor: () => content };
  const world = createWorld({
    seed: options.seed ?? FLIGHT_SEED,
    rules: variant.rules,
    stages: source,
  });
  const rename = options.alienOf ?? ((id: string) => id);
  const frames: Snap[][] = [];
  let settled = -1;
  for (let step = 0; step < options.steps; step += 1) {
    if (!options.armed) world.dive.armed = false;
    const events = stepWorld(world, 0);
    if (!options.armed) world.dive.armed = false;
    if (settled < 0 && events.some((event) => event.type === 'formation-settled')) settled = step;
    frames.push(
      world.fleet.enemies
        .filter((enemy) => enemy.state !== 'standby' && enemy.state !== 'dead')
        .map((enemy) => ({
          id: enemy.id,
          alien: rename(enemy.alienId),
          x: enemy.x,
          y: enemy.y,
          state: enemy.state,
          wave: enemy.wave,
        })),
    );
  }
  const homes = world.fleet.enemies.map((enemy) => ({
    alien: rename(enemy.alienId),
    x: enemy.x,
    y: enemy.y,
    wave: enemy.wave,
    id: enemy.id,
  }));
  return { frames, settled, homes, total: world.fleet.enemies.length };
}

/** The Hungarian algorithm: a minimum-cost assignment on a square matrix, row → column. */
export function hungarian(cost: readonly (readonly number[])[]): number[] {
  const n = cost.length;
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);
  const at = (array: number[], index: number): number => array[index] ?? 0;
  for (let i = 1; i <= n; i += 1) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(Infinity);
    const used = new Array<boolean>(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = at(p, j0);
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j += 1) {
        if (used[j] === true) continue;
        const cur = (cost[i0 - 1]?.[j - 1] ?? 0) - at(u, i0) - at(v, j);
        if (cur < at(minv, j)) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (at(minv, j) < delta) {
          delta = at(minv, j);
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j += 1) {
        if (used[j] === true) {
          u[at(p, j)] = at(u, at(p, j)) + delta;
          v[j] = at(v, j) - delta;
        } else minv[j] = at(minv, j) - delta;
      }
      j0 = j1;
    } while (at(p, j0) !== 0);
    do {
      const j1 = at(way, j0);
      p[j0] = at(p, j1);
      j0 = j1;
    } while (j0 !== 0);
  }
  const assign = new Array<number>(n).fill(-1);
  for (let j = 1; j <= n; j += 1) if (at(p, j) > 0) assign[at(p, j) - 1] = j - 1;
  return assign;
}

export interface Comparison {
  /** Mean cost per enemy, with an unmatched or wrong-type enemy costing {@link CAP}. */
  readonly capped: number;
  readonly matched: number;
  readonly n: number;
  /** Mean distance over the same-type matches alone. */
  readonly matchedMean: number;
}

/** Match two fields by type and position and cost the match. `undefined` when both are empty. */
export function compareSnaps(
  a: readonly { alien: string; x: number; y: number }[],
  b: readonly { alien: string; x: number; y: number }[],
): Comparison | undefined {
  const n = Math.max(a.length, b.length);
  if (n === 0) return undefined;
  const cost: number[][] = [];
  for (let i = 0; i < n; i += 1) {
    const row: number[] = [];
    for (let j = 0; j < n; j += 1) {
      const p = a[i];
      const q = b[j];
      if (p === undefined || q === undefined || p.alien !== q.alien) row.push(CAP);
      else row.push(Math.min(CAP, Math.hypot(p.x - q.x, p.y - q.y)));
    }
    cost.push(row);
  }
  const assign = hungarian(cost);
  let total = 0;
  let matched = 0;
  let matchedSum = 0;
  for (let i = 0; i < n; i += 1) {
    const j = assign[i] ?? 0;
    total += cost[i]?.[j] ?? CAP;
    const p = a[i];
    const q = b[j];
    if (p !== undefined && q !== undefined && p.alien === q.alien) {
      matched += 1;
      matchedSum += Math.hypot(p.x - q.x, p.y - q.y);
    }
  }
  return { capped: total / n, matched, n, matchedMean: matched > 0 ? matchedSum / matched : NaN };
}

/** Whether an anchor puts at least part of a 16 px sprite on the 224×288 field. */
export function onScreen(snap: { x: number; y: number }): boolean {
  return snap.x > -16 && snap.x < 224 && snap.y > -16 && snap.y < 288;
}

export interface Phase {
  readonly steps: number;
  readonly cappedMeanPx: number;
  readonly matchedMeanPx: number;
  readonly coverage: number;
}

const round = (value: number, places = 2): number => Number(value.toFixed(places));

function phaseOf(per: readonly (Comparison | undefined)[], from: number, to: number): Phase {
  const xs = per.slice(from, to).filter((each): each is Comparison => each !== undefined);
  const mean = (key: (each: Comparison) => number): number =>
    xs.reduce((sum, each) => sum + key(each), 0) / Math.max(1, xs.length);
  return {
    steps: xs.length,
    cappedMeanPx: round(mean((each) => each.capped)),
    matchedMeanPx: round(mean((each) => (Number.isNaN(each.matchedMean) ? 0 : each.matchedMean))),
    coverage: round(
      mean((each) => each.matched / each.n),
      3,
    ),
  };
}

/** The first step on which any enemy of each wave is at least partly on screen. */
export function visibleOnset(flight: Flight): Record<number, number> {
  const out: Record<number, number> = {};
  flight.frames.forEach((frame, step) => {
    for (const snap of frame)
      if (out[snap.wave] === undefined && onScreen(snap)) out[snap.wave] = step;
  });
  return out;
}

export interface WaveIdentity {
  readonly wave: number;
  readonly n: number;
  /** The j-th enemy of the wave ends within 1 px of the j-th true one. */
  readonly sameSlot: number;
  /**
   * The j-th enemy's nearest true final position of its type is its own
   * counterpart's: robust to a uniform breathe or sway offset, which a missing
   * captive row causes.
   */
  readonly sameSlotNearest: number;
  readonly meanPx: number;
}

export interface FlightComparison {
  readonly steps: number;
  readonly mode: string;
  readonly visibleOnset: {
    readonly true: Record<number, number>;
    readonly derived: Record<number, number>;
  };
  readonly finalIdentityByWave: readonly WaveIdentity[];
  readonly perWaveEntry: readonly {
    wave: number;
    steps: number;
    cappedMeanPx: number;
    matchedMeanPx: number;
  }[];
  readonly trueSettledStep: number;
  readonly derivedSettledStep: number;
  readonly trueEnemies: number;
  readonly derivedEnemies: number;
  readonly entryPhase: Phase;
  readonly entryPhaseVisibleOnly: Phase;
  readonly settledPhase: Phase;
  readonly allSteps: Phase;
}

/** Compare a derived flight with a true one: the scouts' `fly.ts` report, field for field. */
export function compareFlights(
  truth: Flight,
  derived: Flight,
  steps: number,
  armed: boolean,
): FlightComparison {
  const per = truth.frames.map((frame, step) => compareSnaps(frame, derived.frames[step] ?? []));
  const perVisible = truth.frames.map((frame, step) =>
    compareSnaps(frame.filter(onScreen), (derived.frames[step] ?? []).filter(onScreen)),
  );
  const settle = truth.settled >= 0 ? truth.settled : steps;
  const waves = [...new Set(truth.frames.flat().map((snap) => snap.wave))].sort((a, b) => a - b);
  const perWaveEntry = waves.map((wave) => {
    const inFlight = (frame: readonly Snap[]): boolean =>
      frame.some((snap) => snap.wave === wave && snap.state !== 'home');
    const xs = truth.frames
      .slice(0, settle)
      .map((frame, step) => {
        const other = derived.frames[step] ?? [];
        return inFlight(frame) || inFlight(other)
          ? compareSnaps(
              frame.filter((snap) => snap.wave === wave),
              other.filter((snap) => snap.wave === wave),
            )
          : undefined;
      })
      .filter((each): each is Comparison => each !== undefined);
    const mean = (key: (each: Comparison) => number): number =>
      xs.reduce((sum, each) => sum + key(each), 0) / Math.max(1, xs.length);
    return {
      wave,
      steps: xs.length,
      cappedMeanPx: round(mean((each) => each.capped)),
      matchedMeanPx: round(mean((each) => (Number.isNaN(each.matchedMean) ? 0 : each.matchedMean))),
    };
  });

  const byWave = (homes: readonly Home[]): Map<number, Home[]> => {
    const map = new Map<number, Home[]>();
    for (const home of [...homes].sort((a, b) => a.id - b.id)) {
      const list = map.get(home.wave) ?? [];
      list.push(home);
      map.set(home.wave, list);
    }
    return map;
  };
  const trueWaves = byWave(truth.homes);
  const derivedWaves = byWave(derived.homes);
  const finalIdentityByWave = [...trueWaves.entries()].map(([wave, list]) => {
    const other = derivedWaves.get(wave) ?? [];
    const distances = list.map((home, j) => {
      const o = other[j];
      return o === undefined || o.alien !== home.alien
        ? null
        : Math.hypot(o.x - home.x, o.y - home.y);
    });
    const sameSlotNearest = list.filter((home, j) => {
      const o = other[j];
      if (o === undefined || o.alien !== home.alien) return false;
      let best = Infinity;
      let bestId = -1;
      for (const t of truth.homes) {
        if (t.alien !== o.alien) continue;
        const d = Math.hypot(t.x - o.x, t.y - o.y);
        if (d < best) {
          best = d;
          bestId = t.id;
        }
      }
      return bestId === home.id;
    }).length;
    const known = distances.filter((d): d is number => d !== null);
    return {
      wave,
      n: list.length,
      sameSlot: distances.filter((d) => d !== null && d < 1).length,
      sameSlotNearest,
      meanPx: round(
        known.reduce((sum, d) => sum + d / known.length, 0),
        1,
      ),
    };
  });

  return {
    steps,
    mode: armed ? 'dives armed, no input' : 'dives held off, no input',
    visibleOnset: { true: visibleOnset(truth), derived: visibleOnset(derived) },
    finalIdentityByWave,
    perWaveEntry,
    trueSettledStep: truth.settled,
    derivedSettledStep: derived.settled,
    trueEnemies: truth.total,
    derivedEnemies: derived.total,
    entryPhase: phaseOf(per, 0, settle),
    entryPhaseVisibleOnly: phaseOf(perVisible, 0, settle),
    settledPhase: phaseOf(per, settle, steps),
    allSteps: phaseOf(per, 0, steps),
  };
}
