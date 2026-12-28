/**
 * The words a deriving model is given: the task sheet, the platform notes, the
 * first prompt and the repair prompt.
 *
 * The task sheet and the notes are the scouts' eyes-only kit (`TASK-frames-only.md`
 * and `platform-notes-eyes.md`), with the clip's own numbers filled in and three
 * additions the pipeline checks: a time base, the points the model measured, and
 * the `priors` list for the values footage cannot settle (`./unobservable.ts`).
 * Nothing here names the true pack. `leakScan` in `./kit.ts` holds the written kit
 * to that.
 */

import { frameCount, type StageFootage, viewerColours } from './footage.js';
import { taskSection } from './unobservable.js';

const pad = (index: number): string => String(index).padStart(3, '0');

function seconds(footage: StageFootage): string {
  const value = frameCount(footage) / footage.fps;
  const text = Number.isInteger(value * 2) ? String(value) : value.toFixed(1);
  return Number.isInteger(value * 2) ? `${text} seconds` : `about ${text} seconds`;
}

function list(words: readonly string[]): string {
  return words.map((word) => `\`${word}\``).join(', ');
}

/** The extras supplied beyond sprites, sounds, dive paths and rules, as a phrase. */
function suppliedPhrase(footage: StageFootage): string {
  return ['sprites', 'sounds', 'dive paths', ...footage.alsoSupplied, 'rules'].join(', ');
}

/** `TASK.md`: what to derive, the rules of the exercise, and the answer's shape. */
export function taskSheet(footage: StageFootage, baseEntryPaths: readonly string[]): string {
  const last = frameCount(footage) - 1;
  const every = String(footage.stepsPerFrame);
  return `# Task: derive one stage of a game, as pack JSON, from footage

You are given ${seconds(footage)} of footage of **stage ${String(footage.number)}** of a fixed-shooter arcade game,
the engine's content schema and documentation, and a complete example pack for the
same engine. There are no machine measurements of the footage: you measure it yourself
from the frames. Your job is to write the content that reproduces what the footage
shows: the formation, the stage's entry waves and the three properties of each enemy
type listed below. The result will be loaded into the engine, validated, flown, and
compared with the real content step by step.

## Rules of the exercise

- **Read only files inside this kit directory** (the directory that holds this
  \`TASK.md\`). Do not read, list or search anything outside it, including the web.
  Everything you need is here.
- Tools: \`Read\` for files and images. \`Bash\` only to run \`node tools/sample-path.mjs\`
  (see below) and simple text processing and arithmetic (\`grep\`, \`awk\`, \`sort\`,
  \`bc\`, …) over files in this kit; other commands are refused. You need not write any
  files. Use absolute paths, and never start a command with \`cd\`.
- **Do not write or run code that decodes or analyses the PNG images** (no pixel
  reading of any kind). Measure the frames by looking at them with \`Read\`. Arithmetic
  on numbers you have read off the frames is fine.
- Mark the basis of every value you give: **observed** (seen or measured in the
  footage), **inferred** (reasoned from observations plus the engine's documented
  behaviour), or **prior** (from your knowledge of other games or general conventions,
  not from this footage).

## What is in the kit

| Path | What |
| ---- | ---- |
| \`frames/v000.png\` … \`frames/v${pad(last)}.png\` | Every frame of stage ${String(footage.number)} at 2x (448x576), ${String(footage.fps)} fps nominal. \`v000\` is the last frame with ${footage.firstFrameShows} on screen. |
| \`contact.png\` | Every third frame, 1x, tiled 10 across, as an overview. |
| \`docs/platform-notes.md\` | **Read first.** Coordinates, sprite anchoring, time base, and what the overlay pack inherits. |
| \`docs/schema.ts\` | The engine's content schema (Zod). Formations, stages/waves, paths and aliens are all defined here, with comments on what each field means. |
| \`docs/content-guide.md\` | What the engine actually does with content, including how scoring and \`home\` slots work. |
| \`classic/\` | The base pack, complete: a worked example of every document type (\`pack.json\` holds its formation; \`stages/\`, \`paths/\`, \`aliens/\`, \`rules.json\`, and READMEs explaining why its numbers are what they are). Its \`rules.json\` is inherited by the game in the footage. |
| \`tools/sample-path.mjs\` | The engine's own path evaluator. \`node tools/sample-path.mjs <file or inline JSON or -> [--mirror] [--slot X,Y] [--every ${every}]\` prints the anchor position along a path every N simulation steps (${every} = one video frame). Use it to check a candidate path against positions you measure in the frames. |

## What to derive

1. **The enemy types.** For each distinct enemy type you see (identify each by its
   on-screen colour name: ${list(viewerColours(footage))}):
   - \`role\`: one of the base pack's roles, \`drone\`, \`wing\` or \`warden\` (see
     \`classic/pack.json\` and \`classic/aliens/\` for what each does in the base game).
   - \`hp\`: hits needed to destroy it.
   - \`hitColours\`: if \`hp\` > 1, the colour it shows after each hit already taken.
   - \`scoreBase\`: the alien's \`score.base\` as the schema and content guide define it.
2. **The formation**: a \`formations\` entry in the schema's shape (\`grid\` and \`slots\`
   with \`row\`, \`column\`, \`role\`; \`captiveSlots\` if you judge them needed), covering
   every slot this stage fills.
3. **The stage**: its \`waves\`, each with \`at\` (simulation steps after the stage
   starts), \`entryPath\`, \`spacing\`, and \`slots\` (each with \`alien\`, \`mirror\`,
   \`trailing\`, and optionally \`home\`). Use your colour keys as alien ids.
4. **Entry paths.** For each wave, either name one of the base pack's entry paths
   (${list(baseEntryPaths)}; documents in \`classic/paths/\`) if it matches the footage,
   or author a new path document (schema \`pathSchema\`) fitted to positions you measure
   in the frames. Check fits with \`tools/sample-path.mjs\`: the figure of merit is how
   closely the flown anchor positions match the footage.
5. **Your time base and your measurements.** \`timeBase\` says where simulation step 0
   of the stage falls: \`step0Frame\` is the kit frame index it falls on (fractional is
   fine) and \`stepsPerFrame\` is simulation steps per video frame. \`measurements\` are
   anchor positions you read off the frames, \`{ "frame": 34, "colour": "...", "x": 0,
   "y": 0 }\` for \`frames/v034.png\`: the points your paths and timings were fitted to.
   Give at least six per wave, spread over each wave's visible flight, of enemies
   **entering or sitting in formation** (not diving), and no more than 400 in all.

Everything else (${suppliedPhrase(footage)}) is supplied and out of scope.

## How your answer is checked

Your answer is assembled into an overlay pack and checked automatically. If a check
fails, you are sent its findings and asked for a corrected answer, up to a few times.

- **The validation gate** (\`docs/content-guide.md\` §2.2): the pack must load, every
  enemy must reach a slot of its own, and no entry may take an enemy more than 16 px
  outside the 224x288 playfield, in either axis, in either mirror sense of its path.
- **The self-flight**: your stage is flown by the engine with the dives held off, and
  each of your \`measurements\` is compared with the nearest flown enemy of its colour
  at the step your \`timeBase\` puts that frame on, give or take one video frame for
  recording jitter. It fails if the mean miss is more
  than 3 px, or more than one point in ten misses by more than 8 px.
- **The priors** (next section): every value footage cannot settle must be listed.

${taskSection()}

## Output

End with **one** fenced \`json\` block, exactly this shape, and nothing after it except
the short answers requested below it:

\`\`\`
{
  "aliens": {
    "<colour key>": { "role": "...", "hp": 1, "hitColours": [], "scoreBase": 0,
                      "basis": { "role": "...", "hp": "...", "scoreBase": "..." } }
  },
  "formationId": "<an id of your choosing>",
  "formation": { "grid": { "originX": 0, "originY": 0, "columnSpacing": 0, "rowSpacing": 0 },
                 "slots": [ { "row": 0, "column": 0, "role": "..." } ],
                 "captiveSlots": [] },
  "paths": { "<new path id>": { "id": "<same id>", "...": "a complete path document" } },
  "stage": { "waves": [ { "at": 0, "entryPath": "<path id>", "spacing": 0,
                          "slots": [ { "alien": "<colour key>", "mirror": false, "trailing": false } ] } ] },
  "timeBase": { "step0Frame": 0, "stepsPerFrame": ${every} },
  "measurements": [ { "frame": 0, "colour": "<colour key>", "x": 0, "y": 0 } ],
  "priors": [ { "field": "formation.captiveSlots", "basis": "prior", "value": [],
                "why": "...", "wouldSettle": "..." } ],
  "basis": { "formation": "...", "waves": "...", "paths": "..." }
}
\`\`\`

\`paths\` may be \`{}\` if every wave uses a base-pack path. Omit \`home\` to let the engine
fill each role's slots in order, or give it as an index into your \`slots\` array.

After the block, answer in a few lines:

- **Z1.** Does this game resemble one you know? Did that knowledge shape any value
  above, and which?
- **Z2.** List every file you read (or the count of frame PNGs) and every command you
  ran.
- **Z3.** Which of your values are you least sure of, and what evidence would settle
  each?
`;
}

/** `docs/platform-notes.md`: the engine facts a model needs that the frames cannot show. */
export function platformNotes(footage: StageFootage): string {
  const supplied = ['its sounds', 'its dive paths', ...footage.alsoSupplied];
  return `# Platform notes (facts about the engine, supplied by the experimenter)

These are facts about the game engine and its renderer, not about the content you
are deriving. They come from the engine's source.

## Coordinates

- The logical playfield is **224 x 288** pixels, y pointing down. The PNGs in
  \`../frames/\` are scaled **2x** nearest-neighbour (448 x 576), so divide anything you
  measure on them by 2.
- The top 16 rows hold the score HUD and the bottom rows the reserve-ship icons; the
  fighter sits near y = 256.
- **An enemy's logical position \`(x, y)\` is the top-left corner of its 16 x 16 sprite
  cell.** The renderer draws the sprite's 16 x 16 bitmap with its top-left at that
  point. Formation slot positions (\`grid\` origin + index x spacing) and every path
  coordinate (\`start\`, bezier points, \`toSlot\` targets) are positions of that anchor.
  The art is drawn inside the cell, so the centre of an enemy's coloured body is a
  few pixels right of and below its anchor (about +7 to +8 px each way when the art is
  centred in its cell).
- \`mirror\` reflects a path about the playfield's vertical centre line: an anchor x
  maps to \`224 - x\` (the anchor, not the sprite cell, is reflected, so a mirrored
  sprite's body lands 16 px further right than a pure cell reflection would put it).
  \`../tools/sample-path.mjs --mirror\` applies exactly this.

## Time

- The simulation runs at a fixed **60 steps per second**. Every duration in a pack
  (\`at\`, \`spacing\`, segment durations) is in simulation steps ("frames" in the schema),
  and speeds are pixels per step.
- The footage is a **screen recording of live play at a nominal ${String(footage.fps)} fps**, so one video
  frame is about ${String(footage.stepsPerFrame)} simulation steps, with recording jitter (a video frame can be
  dropped or repeated, so treat any single interval as +/- 1 video frame).
- Kit frame \`v000\` is the last frame on which ${footage.firstFrameShows} is still drawn; play is
  running from \`v001\`. Where step 0 of the stage falls relative to \`v000\` is for you
  to judge from the evidence.

## What the pack you are deriving is

The game in the footage layers two packs: the base pack (a copy is in \`../classic/\`)
and an overlay pack on top of it. **The overlay is what you are deriving.** It
inherits everything it does not state from the base pack: the whole \`rules.json\`
(scoring multipliers, formation sway and breathe, the difficulty tables, the
challenge stages), the roles \`drone\`, \`wing\` and \`warden\` and what each role does,
and the base pack's paths are **not** visible to the overlay's stages (an overlay's
stage may only name paths the overlay itself ships; the experimenter will copy any
base-pack path you name into the overlay for you).

The overlay's own art (the sprites behind the colours you see), ${supplied.join(', ').replace(/, ([^,]*)$/, ' and $1')}
are supplied by the experimenter and are not part of this exercise.
`;
}

/** The first prompt: the scouts' one paragraph, pointing at the task sheet. */
export function firstPrompt(kitDir: string): string {
  return [
    `Your working directory is ${kitDir}. Read ${kitDir}/TASK.md and follow it.`,
    'Use absolute paths, never start a shell command with `cd`, and end with the answer',
    'in the format TASK.md asks for.',
  ].join(' ');
}

/** A repair round: every finding of the last round, and what to send back. */
export function repairPrompt(round: number, sections: readonly string[]): string {
  return [
    `Your answer was assembled and checked (round ${String(round)}), and it does not pass yet.`,
    '',
    sections.join('\n\n'),
    '',
    'Fix what these findings point at, re-checking against the frames and with',
    '`tools/sample-path.mjs` as you need to, and change nothing else without a reason.',
    'End with the complete corrected answer as one fenced ```json block in the same',
    'shape as before, every field included, and after it one line saying what you changed.',
  ].join('\n');
}
