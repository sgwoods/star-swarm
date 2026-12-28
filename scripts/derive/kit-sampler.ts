/**
 * The kit's path sampler: the engine's own path schema and evaluator, bundled by
 * `./kit.ts` into one self-contained `tools/sample-path.mjs`, so a deriving model
 * can fly a candidate path and compare it with what it measured without reading
 * anything outside its kit. This is the scouts' `sample-path.ts`.
 *
 * Not imported by anything. It is an entry point for the bundler, and it runs when
 * the bundle runs.
 *
 * It reads a path document from a file only inside its own kit (the directory
 * above `tools/`). The model may run it with any arguments, and a sampler that
 * read any file would hand it the true pack's paths, sampled.
 */

import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { pathSchema } from '../../src/content/schema.js';
import { compilePath, samplePath } from '../../src/sim/paths.js';

/** One video frame in simulation steps, set by the bundler for the clip in the kit. */
const DEFAULT_EVERY = process.env['SAMPLE_EVERY'] ?? '1';

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help')) {
  console.log(`usage: node sample-path.mjs <path.json | '-' for stdin | inline JSON> [--mirror] [--slot X,Y] [--every N] [--max F]
  Prints "frame x y heading segment" every N simulation steps (default ${DEFAULT_EVERY}, one video frame).
  x,y is the enemy's logical anchor (top-left of its 16x16 sprite) in playfield pixels.
  --slot X,Y gives the formation slot anchor a toSlot segment homes on (default 104,80).`);
  process.exit(0);
}

/** The kit this copy of the sampler belongs to: the directory above `tools/`. */
const KIT = dirname(dirname(realpathSync(fileURLToPath(import.meta.url))));

function readInsideKit(file: string): string {
  let real: string;
  try {
    real = realpathSync(resolve(file));
  } catch {
    console.error(`no such file: ${file}`);
    process.exit(2);
  }
  if (!real.startsWith(`${KIT}${sep}`)) {
    console.error(`refusing ${file}: the sampler reads files inside its own kit only (${KIT})`);
    process.exit(2);
  }
  return readFileSync(real, 'utf8');
}

const source = args[0] ?? '-';
const text =
  source === '-'
    ? readFileSync(0, 'utf8')
    : source.trim().startsWith('{')
      ? source
      : readInsideKit(source);
const parsed = pathSchema.safeParse(JSON.parse(text));
if (!parsed.success) {
  console.error(`INVALID path document:\n${JSON.stringify(parsed.error.issues, null, 2)}`);
  process.exit(2);
}

const option = (name: string, fallback: string): string => {
  const index = args.indexOf(name);
  return index >= 0 ? (args[index + 1] ?? fallback) : fallback;
};
const [slotX, slotY] = option('--slot', '104,80').split(',').map(Number);
const every = Number(option('--every', DEFAULT_EVERY));
const max = Number(option('--max', '2000'));
const mirror = args.includes('--mirror');
const path = compilePath(parsed.data, { mirror, slot: [slotX ?? 104, slotY ?? 80] });

console.log(
  `# ${parsed.data.id} mirror=${String(mirror)} totalFrames=${path.totalFrames.toFixed(1)} slot=${String(slotX)},${String(slotY)}`,
);
for (let frame = 0; frame <= Math.min(max, Math.ceil(path.totalFrames)); frame += every) {
  const sample = samplePath(path, frame);
  console.log(
    `${String(frame)} ${sample.x.toFixed(1)} ${sample.y.toFixed(1)} ${sample.heading.toFixed(0)} ${String(sample.segment)}`,
  );
}
const end = samplePath(path, path.totalFrames);
console.log(
  `${path.totalFrames.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)} ${end.heading.toFixed(0)} end`,
);
