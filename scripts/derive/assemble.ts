/**
 * Turn a model's answer into a pack the engine loads: the scouts' `assemble.py`,
 * generalised over any footage entry and kept blind.
 *
 * **Derived**, from the answer: the formation, the one stage's waves, every new
 * path, and each alien's `role`, `hp` and `score.base`.
 * **Supplied**, from the true pack, because they are out of scope: each alien's
 * sprite, hit sprites, fire, dive paths, abilities and hit padding, and the
 * pack's palette. Sounds and effects are not supplied. The overlay inherits the
 * base pack's, which changes nothing the simulation does.
 *
 * **Blind.** Everything is renamed on the way in: the pack and variant are
 * `derived`, the stage is `derived-1`, aliens and sprites take the colour keys the
 * model used, and supplied dive paths become `supplied-dive-1`, `-2` and so on. So
 * no gate message sent back to the model can name the true pack or its content.
 * The scorer maps the names back through {@link Correspondence}.
 */

import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { Answer } from './answer.js';
import { canonicalColour, type StageFootage } from './footage.js';

/** The derived pack's id, its variant's id and its stage's id. */
export const DERIVED_PACK = 'derived';
export const DERIVED_VARIANT = 'derived';
export const DERIVED_STAGE = 'derived-1';

/** The base pack every overlay in the catalogue layers over. */
export const BASE_PACK = 'classic';

type Json = Record<string, unknown>;

/** How the derived names map back to the truth, for the scorer. */
export interface Correspondence {
  readonly truthVariant: string;
  readonly truthPack: string;
  readonly truthStage: string;
  readonly derivedVariant: string;
  readonly derivedStage: string;
  /** Derived alien id (a colour key) → true alien id. */
  readonly aliens: Readonly<Record<string, string>>;
}

export interface Assembly {
  /** Repo-relative document path inside the derived pack → its JSON. */
  readonly files: ReadonlyMap<string, Json>;
  /** The derived variant document. */
  readonly variant: Json;
  readonly correspondence: Correspondence;
  /** Things the model should hear about: they will make the pack fail, or are wrong. */
  readonly problems: readonly string[];
  /** Things a reader of the run should know, and the model need not. */
  readonly notes: readonly string[];
}

function readJson(path: string): Json {
  return JSON.parse(readFileSync(path, 'utf8')) as Json;
}

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The pack, other than the base, that ships the true stage the footage shows. */
export function truthPackOf(repoRoot: string, footage: StageFootage): string {
  const variant = readJson(join(repoRoot, 'variants', `${footage.variant}.json`));
  const packs = Array.isArray(variant['packs']) ? (variant['packs'] as string[]) : [];
  const shipping = packs.filter((pack) => {
    try {
      readFileSync(join(repoRoot, 'packs', pack, 'stages', `${footage.stage}.json`));
      return true;
    } catch {
      return false;
    }
  });
  const pack = shipping.at(-1);
  if (pack === undefined) {
    throw new Error(`variant ${footage.variant} layers no pack shipping stage ${footage.stage}`);
  }
  return pack;
}

const WAVE_KEYS = ['at', 'entryPath', 'spacing', 'slots'] as const;
const SLOT_KEYS = ['alien', 'path', 'mirror', 'trailing', 'home'] as const;
const FORMATION_KEYS = ['id', 'grid', 'slots', 'captiveSlots'] as const;

function pick(source: Json, keys: readonly string[], where: string, notes: string[]): Json {
  const out: Json = {};
  for (const [key, value] of Object.entries(source)) {
    if (keys.includes(key)) out[key] = value;
    else notes.push(`${where}: dropped key "${key}", which the assembler does not carry`);
  }
  return out;
}

/** Assemble an answer into documents. Pure apart from reading the true pack and the base pack. */
export function assemble(repoRoot: string, footage: StageFootage, answer: Answer): Assembly {
  const problems: string[] = [];
  const notes: string[] = [];
  const truthPack = truthPackOf(repoRoot, footage);
  const truthDir = join(repoRoot, 'packs', truthPack);
  const baseDir = join(repoRoot, 'packs', BASE_PACK);
  const truthManifest = readJson(join(truthDir, 'pack.json'));
  const files = new Map<string, Json>();

  const colourOfTrue = new Map(Object.entries(footage.colours).map(([colour, id]) => [id, colour]));
  const enemyColours = new Set(Object.keys(footage.colours));

  // Supplied dive paths, renamed in order of first appearance.
  const diveNames = new Map<string, string>();
  const diveName = (trueId: string): string => {
    let name = diveNames.get(trueId);
    if (name === undefined) {
      name = `supplied-dive-${String(diveNames.size + 1)}`;
      diveNames.set(trueId, name);
      const doc = readJson(join(truthDir, 'paths', `${trueId}.json`));
      files.set(`paths/${name}.json`, { ...doc, id: name });
    }
    return name;
  };

  const sprite = (trueSprite: string, as: string): string => {
    const doc = readJson(join(truthDir, 'sprites', `${trueSprite}.json`));
    files.set(`sprites/${as}.json`, { ...doc, id: as });
    return as;
  };

  /** A true alien document, renamed into the derived pack's vocabulary. */
  const supplied = (colour: string, trueId: string): Json => {
    const doc = readJson(join(truthDir, 'aliens', `${trueId}.json`));
    const out: Json = { ...doc, id: colour, sprite: sprite(String(doc['sprite']), colour) };
    delete out['sounds'];
    delete out['hitSprites'];
    if (isRecord(doc['dive'])) {
      const dive = { ...doc['dive'] };
      if (Array.isArray(dive['paths'])) dive['paths'] = (dive['paths'] as string[]).map(diveName);
      out['dive'] = dive;
    }
    if (Array.isArray(doc['abilities'])) {
      out['abilities'] = (doc['abilities'] as Json[]).map((ability) => {
        const renamed: Json = { ...ability };
        for (const key of ['into', 'alien']) {
          const target = ability[key];
          if (typeof target !== 'string') continue;
          const as = colourOfTrue.get(target);
          if (as === undefined) {
            throw new Error(
              `footage entry for ${footage.stage}: alien ${trueId}'s ${String(ability['type'])} names ${target}, which no colour maps to`,
            );
          }
          renamed[key] = as;
        }
        return renamed;
      });
    }
    return out;
  };

  // --- aliens
  const aliens: Record<string, string> = {};
  const given = new Set<string>();
  for (const [key, alien] of Object.entries(answer.aliens)) {
    const colour = canonicalColour(footage, key);
    const trueId = footage.colours[colour];
    if (trueId === undefined) {
      problems.push(
        `aliens.${key}: "${key}" is not one of the enemy colours on the task sheet (${[...enemyColours].join(', ')}); a damaged colour belongs in its alien's hitColours`,
      );
      continue;
    }
    if (given.has(colour)) {
      problems.push(`aliens.${key}: the colour ${colour} is given twice`);
      continue;
    }
    given.add(colour);
    const doc = supplied(colour, trueId);
    doc['role'] = alien.role;
    doc['hp'] = alien.hp;
    doc['score'] = { base: alien.scoreBase };
    const hits: string[] = [];
    for (const name of alien.hitColours) {
      const hitColour = canonicalColour(footage, name);
      const hitSprite = footage.hitColours[hitColour];
      if (hitSprite === undefined) {
        notes.push(`aliens.${key}.hitColours: "${name}" names no damaged colour; ignored`);
        continue;
      }
      hits.push(sprite(hitSprite, hitColour));
    }
    if (alien.hp > 1 && hits.length > 0) doc['hitSprites'] = hits;
    files.set(`aliens/${colour}.json`, doc);
    aliens[colour] = trueId;
  }
  for (const [colour, trueId] of Object.entries(footage.colours)) {
    if (given.has(colour)) continue;
    problems.push(
      `aliens: the footage shows ${colour} enemies and the answer gives no "${colour}" alien`,
    );
    // Supplied as the truth has it so the rest of the pack can still be flown
    // and gated. The scorer counts it as not derived.
    files.set(`aliens/${colour}.json`, supplied(colour, trueId));
    aliens[colour] = trueId;
    notes.push(
      `aliens.${colour}: not in the answer; supplied from the true pack so the stage loads`,
    );
  }

  // --- paths: the answer's own, then any base-pack path a wave names
  const answerPaths = new Set<string>();
  for (const [id, doc] of Object.entries(answer.paths)) {
    if (doc['id'] !== undefined && doc['id'] !== id) {
      notes.push(`paths.${id}: its "id" did not match its key; the key was used`);
    }
    files.set(`paths/${id}.json`, { ...doc, id });
    answerPaths.add(id);
  }

  // --- stage
  const formationId = answer.formationId ?? 'derived-formation';
  const waves = answer.stage.waves.map((wave, index) => {
    const out = pick(wave, WAVE_KEYS, `stage.waves[${String(index)}]`, notes);
    const slots = Array.isArray(wave['slots']) ? (wave['slots'] as unknown[]) : [];
    out['slots'] = slots.map((slot, slotIndex) => {
      if (!isRecord(slot)) return slot;
      const kept = pick(
        slot,
        SLOT_KEYS,
        `stage.waves[${String(index)}].slots[${String(slotIndex)}]`,
        notes,
      );
      if (typeof kept['alien'] === 'string')
        kept['alien'] = canonicalColour(footage, kept['alien']);
      return kept;
    });
    return out;
  });
  const named = new Set<string>();
  for (const wave of waves) {
    if (typeof wave['entryPath'] === 'string') named.add(wave['entryPath']);
    for (const slot of wave['slots'] as unknown[]) {
      if (isRecord(slot) && typeof slot['path'] === 'string') named.add(slot['path']);
    }
  }
  for (const id of named) {
    if (answerPaths.has(id) || files.has(`paths/${id}.json`)) continue;
    try {
      const doc = readJson(join(baseDir, 'paths', `${id}.json`));
      files.set(`paths/${id}.json`, doc);
      notes.push(`paths.${id}: a base-pack path, copied into the overlay`);
    } catch {
      problems.push(
        `stage: a wave names path "${id}", which is neither in "paths" nor a base-pack path`,
      );
    }
  }
  files.set(`stages/${DERIVED_STAGE}.json`, {
    id: DERIVED_STAGE,
    kind: 'normal',
    formation: formationId,
    waves,
  });

  // --- manifest
  const formation = pick(answer.formation, FORMATION_KEYS, 'formation', notes);
  formation['id'] = formationId;
  if (Array.isArray(formation['captiveSlots']) && formation['captiveSlots'].length === 0) {
    delete formation['captiveSlots'];
  }
  const roles = new Set<string>(['drone', 'wing', 'warden']);
  for (const doc of files.values()) if (typeof doc['role'] === 'string') roles.add(doc['role']);
  if (Array.isArray(formation['slots'])) {
    for (const slot of formation['slots'] as unknown[]) {
      if (isRecord(slot) && typeof slot['role'] === 'string') roles.add(slot['role']);
    }
  }
  const manifest: Json = {
    id: DERIVED_PACK,
    name: 'Derived',
    version: '0.0.0-derived',
    description: 'Derived from footage by scripts/derive.ts. An overlay on the base pack.',
    roles: Object.fromEntries(
      [...roles].sort().map((role) => [role, { label: role.toUpperCase() }]),
    ),
    formations: { [formationId]: formation },
    stageSequence: { normal: { rows: [DERIVED_STAGE], repeatLast: 1 } },
  };
  if (Array.isArray(truthManifest['palette'])) manifest['palette'] = truthManifest['palette'];
  files.set('pack.json', manifest);

  // --- the variant: the base game's personas fly it, as they fly any overlay on its rules
  const base = readJson(join(repoRoot, 'variants', `${BASE_PACK}.json`));
  const variant: Json = {
    id: DERIVED_VARIANT,
    name: 'DERIVED',
    description: 'DERIVED FROM FOOTAGE',
    packs: [BASE_PACK, DERIVED_PACK],
  };
  if (isRecord(base['autoplay'])) variant['autoplay'] = base['autoplay'];

  return {
    files,
    variant,
    correspondence: {
      truthVariant: footage.variant,
      truthPack,
      truthStage: footage.stage,
      derivedVariant: DERIVED_VARIANT,
      derivedStage: DERIVED_STAGE,
      aliens,
    },
    problems,
    notes,
  };
}

/**
 * Write an assembly as a tree the validator takes as its roots: `packs/` holding a
 * copy of the base pack and the derived pack, `variants/` holding the derived
 * variant alone, and an empty `shelf/`. Replaces whatever was there.
 */
export function writeTree(repoRoot: string, assembly: Assembly, treeDir: string): void {
  rmSync(treeDir, { recursive: true, force: true });
  const packs = join(treeDir, 'packs');
  mkdirSync(packs, { recursive: true });
  cpSync(join(repoRoot, 'packs', BASE_PACK), join(packs, BASE_PACK), { recursive: true });
  const derived = join(packs, DERIVED_PACK);
  for (const [file, doc] of assembly.files) {
    const path = join(derived, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);
  }
  mkdirSync(join(treeDir, 'variants'), { recursive: true });
  writeFileSync(
    join(treeDir, 'variants', `${DERIVED_VARIANT}.json`),
    `${JSON.stringify(assembly.variant, null, 2)}\n`,
  );
  mkdirSync(join(treeDir, 'shelf'), { recursive: true });
}

/** The roots of a tree, as `scripts/validate-packs.ts` takes them. */
export function treeRoots(treeDir: string): { packs: string; variants: string; shelf: string } {
  return {
    packs: join(treeDir, 'packs'),
    variants: join(treeDir, 'variants'),
    shelf: join(treeDir, 'shelf'),
  };
}

/** Every file in the derived pack, for a report. */
export function derivedFiles(treeDir: string): string[] {
  const root = join(treeDir, 'packs', DERIVED_PACK);
  const out: string[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      if (name.isDirectory()) walk(join(dir, name.name), `${prefix}${name.name}/`);
      else out.push(`${prefix}${name.name}`);
    }
  };
  walk(root, '');
  return out.sort();
}
