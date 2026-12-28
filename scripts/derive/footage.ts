/**
 * The footage a derivation can start from: which committed clip shows which stage,
 * and what the experimenter supplies beside it.
 *
 * A clip on its own does not say where a stage begins or ends, or which on-screen
 * colour is which enemy's art. Finding those from the pixels is the perception aid's
 * job, a later stage of the pipeline. Until it lands, an entry here is the
 * experimenter's half of the setup, written down once so that every run of a clip
 * gets the same kit. That is also its caveat: an entry is written by somebody who
 * has seen the true pack. `stage`, `variant` and the alien ids in `colours` are
 * used to assemble and to score. They never reach the model's kit, and
 * `leakScan` in `./kit.ts` fails a kit that contains any of them.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export interface StageFootage {
  /** The committed clip, relative to the repository root. */
  readonly clip: string;
  /**
   * The clip's SHA-256, as the frame range below was measured on. A clip rendered
   * again from its log is a different file whose stage starts on a different
   * frame, so `buildKit` refuses a clip that no longer matches, and a test fails on
   * the day one is replaced.
   */
  readonly sha256: string;
  /**
   * The stage document the clip shows, in the game that recorded it. It is the
   * target a derivation is named by and the truth a score is measured against.
   */
  readonly stage: string;
  /** The variant that recorded the clip. Its packs ship the true stage. */
  readonly variant: string;
  /** The stage number the clip shows, as the variant plays it. */
  readonly number: number;
  /** The clip's nominal frame rate. */
  readonly fps: number;
  /** Simulation steps per video frame at that rate (60 Hz over `fps`). */
  readonly stepsPerFrame: number;
  /**
   * The first raw frame of the stage, counting from 0: the last frame on which the
   * card shown before play is still drawn. It becomes the kit's `v000`.
   */
  readonly firstFrame: number;
  /** The last raw frame of the stage, before the next stage's first enemy shows. */
  readonly lastFrame: number;
  /** What `v000` shows, for the task sheet: the card play begins behind. */
  readonly firstFrameShows: string;
  /**
   * The enemy colours a viewer names, each mapped to the true alien whose art
   * shows it. The art is supplied, not derived, so the assembler needs to know
   * which sprite, dive and fire belong to a colour the model names.
   */
  readonly colours: Readonly<Record<string, string>>;
  /** Colours an enemy turns once it has been hit, mapped to the sprite that shows it. */
  readonly hitColours: Readonly<Record<string, string>>;
  /** Other names a model has used for a colour above, mapped to the colour. */
  readonly aliases: Readonly<Record<string, string>>;
  /** What else is supplied and out of scope, beyond sprites, sounds, dive paths and rules. */
  readonly alsoSupplied: readonly string[];
}

/**
 * Every stage a committed clip shows that a derivation has been set up for.
 *
 * The frame ranges are the scouts' (`docs/media/README.md` describes both clips):
 * Deep Sea's stage 1 runs from raw frame 78, the last with the title card, to 302,
 * and stage 2's first wave shows at 304. Mirage's runs from raw frame 12, the last
 * with the settings card, to 334, where the last stinger dies.
 */
export const FOOTAGE: readonly StageFootage[] = [
  {
    clip: 'docs/media/m4-forge.gif',
    sha256: 'efe6a2a0bbca15ac44ad6737d02c3af693df88639d22ec7215d35bb6ce4e2981',
    stage: 'reef-1',
    variant: 'deep-sea',
    number: 1,
    fps: 10,
    stepsPerFrame: 6,
    firstFrame: 78,
    lastFrame: 302,
    firstFrameShows: 'the title card',
    colours: { purple: 'angler', green: 'lanternfish', pink: 'gulper' },
    hitColours: { cyan: 'gulper-hit' },
    aliases: { blue: 'cyan' },
    alsoSupplied: [],
  },
  {
    clip: 'docs/media/m3-mirage.gif',
    sha256: '70af27fcd889e4dea50cbc4dee243b79379b7f8c3a56fec67dea245443ad27c8',
    stage: 'mirage-1',
    variant: 'mirage',
    number: 1,
    fps: 15,
    stepsPerFrame: 4,
    firstFrame: 12,
    lastFrame: 334,
    firstFrameShows: 'the settings card',
    colours: { grey: 'echo', purple: 'glass', orange: 'shell', red: 'stinger' },
    hitColours: {},
    aliases: {},
    alsoSupplied: ['any special abilities of its aliens'],
  },
];

/** A file's SHA-256, to hold a footage entry to the clip it was measured on. */
export function clipHash(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/** The number of kit frames: `v000` to `v(n - 1)`. */
export function frameCount(footage: StageFootage): number {
  return footage.lastFrame - footage.firstFrame + 1;
}

/** The colour names a viewer is told about, enemy colours first. */
export function viewerColours(footage: StageFootage): string[] {
  return [...Object.keys(footage.colours), ...Object.keys(footage.hitColours)];
}

/** The colour a name means, through an alias if it is one. */
export function canonicalColour(footage: StageFootage, name: string): string {
  return footage.aliases[name] ?? name;
}

/** The footage entry for a clip and a target stage, or a message saying what exists. */
export function findFootage(clip: string, stage: string): StageFootage {
  const normalised = clip.replace(/^\.\//, '');
  const entry = FOOTAGE.find((each) => each.clip === normalised && each.stage === stage);
  if (entry !== undefined) return entry;
  const known = FOOTAGE.map((each) => `  --footage ${each.clip} --stage ${each.stage}`).join('\n');
  throw new Error(
    `no footage entry for ${normalised} showing stage ${stage}. Set up so far:\n${known}\n` +
      'A new clip needs an entry in scripts/derive/footage.ts.',
  );
}
