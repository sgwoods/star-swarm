/**
 * Assemble the kit a deriving model works in: the frames of one stage, the engine's
 * schema, a redacted content guide, the platform notes, the base pack as a worked
 * example, the engine's path sampler, and the task sheet. That is the scouts' kit,
 * built by one function instead of by hand.
 *
 * The kit is written **outside the repository** (`./model.ts` puts it in the
 * system temp directory). A model started inside the checkout would be handed its
 * git status and recent commits, which name the true pack, before it read a
 * single frame.
 *
 * **Nothing in it may name the true pack.** {@link leakScan} reads every text file
 * the kit holds, the sampler bundle included, for the true pack's id, its name, and
 * the ids of the documents it ships that the base pack does not. {@link buildKit}
 * fails on any hit. The redactions that make the shipped guide and base pack pass
 * are listed rule by rule in {@link GUIDE_REDACTIONS} and {@link BASE_NEUTRALISATIONS},
 * and each must match exactly once. So a guide edit that moves one of the sentences
 * fails the kit loudly rather than leaking quietly.
 */

import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';

import { build } from 'esbuild';

import { BASE_PACK, truthPackOf } from './assemble.js';
import { clipHash, frameCount, type StageFootage } from './footage.js';
import { platformNotes, taskSheet } from './task.js';

/** A rewrite that must match exactly once in the text it is applied to. */
export interface Redaction {
  readonly why: string;
  readonly find: RegExp;
  readonly replace: string;
}

/**
 * What comes out of `docs/content-guide.md` before a model reads it. The scouts'
 * three redactions (their report's §1.3), and one more for the guide's mention of a
 * second themed pack. Each one points the reader at a shipped pack other than
 * the base, or states one of its numbers.
 */
export const GUIDE_REDACTIONS: readonly Redaction[] = [
  {
    why: 'section 11 names a shipped overlay pack and counts its documents',
    find: /\n## 11\. The pack that proved this[\s\S]*$/,
    replace: '\n',
  },
  {
    why: 'section 5 names the pack its two hazards were measured on',
    find: /measured while forging `packs\/[\w-]+\/`/,
    replace: 'measured while forging a pack',
  },
  {
    why: "section 7.3 states a shipped overlay's slot count",
    find: /, and under a quarter of a twenty-six-slot one,\s+so the smaller fleet spends a third of the stage under continuous bombing and the\s+larger one a quarter\./,
    replace: '.',
  },
  {
    why: "section 7.3 points at a shipped overlay's README",
    find: / — `packs\/[\w-]+\/README\.md` records what that cost the\s+first version of it\./,
    replace: '.',
  },
  {
    why: 'section 5 names a second pack that declares audio themes',
    find: /`packs\/classic\/` and `packs\/[\w-]+\/` each declare a second one\./,
    replace: '`packs/classic/` declares a second one.',
  },
];

/** What comes out of the base pack's own documents, by file. */
export const BASE_NEUTRALISATIONS: readonly (Redaction & { readonly file: string })[] = [
  {
    file: 'stages/README.md',
    why: 'names a shipped overlay game',
    find: /without that, the [\w ]+ game\nwould play/,
    replace: 'without that, an overlay game\nwould play',
  },
];

/** Apply rules that must each match once. Throws naming the rule that no longer does. */
export function applyRedactions(text: string, rules: readonly Redaction[], where: string): string {
  let out = text;
  for (const rule of rules) {
    const global = new RegExp(rule.find.source, `${rule.find.flags.replace('g', '')}g`);
    const hits = [...out.matchAll(global)].length;
    if (hits !== 1) {
      throw new Error(
        `kit redaction "${rule.why}" matches ${where} ${String(hits)} times, not once: the text moved, so update the rule in scripts/derive/kit.ts`,
      );
    }
    out = out.replace(rule.find, rule.replace);
  }
  return out;
}

/** The guide as a model reads it: redacted, and without the documentation markers. */
export function redactGuide(text: string): string {
  return applyRedactions(text, GUIDE_REDACTIONS, 'docs/content-guide.md')
    .replace(/<!--[\s\S]*?-->\n?/g, '')
    .replace(/\n{3,}/g, '\n\n');
}

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

function idsIn(packDir: string): Set<string> {
  const ids = new Set<string>();
  for (const kind of ['aliens', 'paths', 'stages', 'sprites', 'sounds']) {
    let names: string[];
    try {
      names = readdirSync(join(packDir, kind));
    } catch {
      continue;
    }
    for (const name of names) if (name.endsWith('.json')) ids.add(name.slice(0, -'.json'.length));
  }
  const manifest = readJson(join(packDir, 'pack.json'));
  const formations = manifest['formations'];
  if (typeof formations === 'object' && formations !== null) {
    for (const id of Object.keys(formations)) ids.add(id);
  }
  return ids;
}

/**
 * The words a kit must not contain: the true pack's id and name, its variant's id
 * and name, and every id the true pack ships that the base pack does not.
 */
export function forbiddenTokens(repoRoot: string, footage: StageFootage): string[] {
  const truthPack = truthPackOf(repoRoot, footage);
  const truthDir = join(repoRoot, 'packs', truthPack);
  const base = idsIn(join(repoRoot, 'packs', BASE_PACK));
  const manifest = readJson(join(truthDir, 'pack.json'));
  const variant = readJson(join(repoRoot, 'variants', `${footage.variant}.json`));
  const tokens = new Set<string>([truthPack, footage.variant, footage.stage]);
  for (const name of [manifest['name'], variant['name']]) {
    if (typeof name === 'string') tokens.add(name);
  }
  for (const id of idsIn(truthDir)) if (!base.has(id)) tokens.add(id);
  return [...tokens].sort();
}

export interface Leak {
  readonly file: string;
  readonly token: string;
  readonly line: number;
  readonly excerpt: string;
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A token as a whole word, case-insensitive, with a space, hyphen or underscore between its words. */
export function tokenPattern(token: string): RegExp {
  const words = token
    .split(/[\s_-]+/)
    .map(escape)
    .join('[\\s_-]?');
  return new RegExp(`(?<![\\w-])${words}(?![\\w-])`, 'i');
}

const TEXT = /\.(?:md|ts|mjs|js|json|txt)$/;

/** Every place a forbidden token appears in a kit's text files. */
export function leakScan(kitDir: string, tokens: readonly string[]): Leak[] {
  const patterns = tokens.map((token) => ({ token, pattern: tokenPattern(token) }));
  const leaks: Leak[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!TEXT.test(entry.name)) continue;
      readFileSync(path, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          for (const { token, pattern } of patterns) {
            const match = pattern.exec(line);
            if (match === null) continue;
            const from = Math.max(0, match.index - 40);
            leaks.push({
              file: relative(kitDir, path),
              token,
              line: index + 1,
              excerpt: line.slice(from, match.index + match[0].length + 40),
            });
          }
        });
    }
  };
  walk(kitDir);
  return leaks;
}

/** The base pack's entry paths, which the task sheet offers by name. */
export function baseEntryPaths(repoRoot: string): string[] {
  return readdirSync(join(repoRoot, 'packs', BASE_PACK, 'paths'))
    .filter((name) => name.startsWith('entry-') && name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
    .sort();
}

/** The ffmpeg arguments that write a stage's frames as `v000.png` onwards, at 2x. */
export function frameArgs(clip: string, footage: StageFootage, outPattern: string): string[] {
  return [
    '-v',
    'error',
    '-i',
    clip,
    '-fps_mode',
    'passthrough',
    '-vf',
    `select='between(n\\,${String(footage.firstFrame)}\\,${String(footage.lastFrame)})',scale=448:576:flags=neighbor`,
    '-start_number',
    '0',
    outPattern,
  ];
}

/** The ffmpeg arguments that tile every third frame of the stage, 10 across, at 1x. */
export function contactArgs(clip: string, footage: StageFootage, out: string): string[] {
  const tiles = Math.ceil(frameCount(footage) / 3);
  const rows = Math.ceil(tiles / 10);
  const { firstFrame: first, lastFrame: last } = footage;
  return [
    '-v',
    'error',
    '-i',
    clip,
    '-fps_mode',
    'passthrough',
    '-vf',
    `select='between(n\\,${String(first)}\\,${String(last)})*not(mod(n-${String(first)}\\,3))',tile=10x${String(rows)}`,
    '-frames:v',
    '1',
    out,
  ];
}

function ffmpeg(args: readonly string[]): void {
  const run = spawnSync('ffmpeg', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.error !== undefined) {
    throw new Error(
      'npm run derive needs ffmpeg on the PATH to cut the frames, and it was not found. ' +
        'Install it (for example `brew install ffmpeg` or `apt-get install ffmpeg`).',
    );
  }
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr.trim()}`);
}

/** Bundle the sampler into one file that needs nothing but Node. */
export async function bundleSampler(repoRoot: string, out: string, every: number): Promise<void> {
  await build({
    entryPoints: [join(repoRoot, 'scripts', 'derive', 'kit-sampler.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: out,
    legalComments: 'none',
    logLevel: 'silent',
    define: { 'process.env.SAMPLE_EVERY': JSON.stringify(String(every)) },
  });
}

export interface KitSummary {
  readonly kitDir: string;
  readonly frames: number;
  readonly files: number;
  readonly forbidden: readonly string[];
}

/** Write the kit for one stage of footage into `kitDir`, replacing it. */
export async function buildKit(
  repoRoot: string,
  footage: StageFootage,
  kitDir: string,
): Promise<KitSummary> {
  const clip = join(repoRoot, footage.clip);
  if (clipHash(clip) !== footage.sha256) {
    throw new Error(
      `${footage.clip} is not the clip its footage entry was measured on, so its frame range is stale: measure firstFrame and lastFrame again and update the entry in scripts/derive/footage.ts`,
    );
  }
  rmSync(kitDir, { recursive: true, force: true });
  for (const dir of ['frames', 'docs', 'tools']) mkdirSync(join(kitDir, dir), { recursive: true });

  ffmpeg(frameArgs(clip, footage, join(kitDir, 'frames', 'v%03d.png')));
  const frames = readdirSync(join(kitDir, 'frames')).filter((name) => name.endsWith('.png')).length;
  if (frames !== frameCount(footage)) {
    throw new Error(
      `expected ${String(frameCount(footage))} frames from ${footage.clip}, ffmpeg wrote ${String(frames)}`,
    );
  }
  ffmpeg(contactArgs(clip, footage, join(kitDir, 'contact.png')));

  writeFileSync(
    join(kitDir, 'docs', 'schema.ts'),
    readFileSync(join(repoRoot, 'src', 'content', 'schema.ts')),
  );
  writeFileSync(
    join(kitDir, 'docs', 'content-guide.md'),
    redactGuide(readFileSync(join(repoRoot, 'docs', 'content-guide.md'), 'utf8')),
  );
  writeFileSync(join(kitDir, 'docs', 'platform-notes.md'), platformNotes(footage));

  const base = join(kitDir, BASE_PACK);
  cpSync(join(repoRoot, 'packs', BASE_PACK), base, { recursive: true });
  for (const rule of BASE_NEUTRALISATIONS) {
    const path = join(base, rule.file);
    writeFileSync(
      path,
      applyRedactions(readFileSync(path, 'utf8'), [rule], `packs/classic/${rule.file}`),
    );
  }

  await bundleSampler(repoRoot, join(kitDir, 'tools', 'sample-path.mjs'), footage.stepsPerFrame);
  writeFileSync(join(kitDir, 'TASK.md'), taskSheet(footage, baseEntryPaths(repoRoot)));

  const forbidden = forbiddenTokens(repoRoot, footage);
  const leaks = leakScan(kitDir, forbidden);
  if (leaks.length > 0) {
    const shown = leaks
      .slice(0, 12)
      .map((leak) => `  ${leak.file}:${String(leak.line)} "${leak.token}": …${leak.excerpt}…`)
      .join('\n');
    throw new Error(`the kit names the true pack, so it is not blind:\n${shown}`);
  }

  let files = 0;
  const count = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) count(path);
      else files += 1;
    }
  };
  count(kitDir);
  return { kitDir, frames, files, forbidden };
}
