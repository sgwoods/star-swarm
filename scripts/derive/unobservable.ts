/**
 * The fields footage cannot settle, and the check that the model marks each one
 * as what it is: a prior, or an inference, rather than a measurement.
 *
 * The scouts found four, each the cause of a remaining error once perception and
 * fitting were right (`data/ss-claim2-robust/report.md` in the firstmate home,
 * section 6): captive slots when no capture is shown, a lone pair's `spacing`,
 * off-screen path starts, and which side a crossing pair ends on. A model will
 * guess each of these silently unless it is asked not to. So the task sheet asks
 * for a `priors` entry for every one that applies, and {@link priorsFeedback}
 * sends back any that are missing.
 *
 * Which ones apply is worked out from the answer itself, because the engine says
 * so: a wave whose slots never apply `spacing` is visible in the wave, and an
 * entry that starts off screen is visible in its sampled path. Crossing lanes are
 * read off the assembled stage's own flight.
 */

import { pathSchema } from '../../src/content/schema.js';
import { compilePath, samplePath } from '../../src/sim/paths.js';
import type { Answer, Prior } from './answer.js';
import { type Flight, onScreen } from './flight.js';

export const UNOBSERVABLE_CLASSES = [
  'captive-slots',
  'lone-pair-spacing',
  'off-screen-start',
  'crossing-pair-side',
] as const;

export type UnobservableClass = (typeof UNOBSERVABLE_CLASSES)[number];

/** What each class is, why footage cannot settle it, and what would. */
export const CLASS_TEXT: Readonly<
  Record<UnobservableClass, { title: string; why: string; wouldSettle: string }>
> = {
  'captive-slots': {
    title: 'Captive slots',
    why: 'Captive slots are used only when an enemy captures the fighter, and a formation without them disables capture silently (`docs/content-guide.md` §7.4). Unless a capture is shown, footage shows no captive slot.',
    wouldSettle: 'footage of a capture, which shows where the captured fighter parks',
  },
  'lone-pair-spacing': {
    title: 'The spacing of a wave that never applies it',
    why: 'A wave launches in pairs and `spacing` separates one launch from the next (`waveLaunchFrames` in `src/sim/enemies.ts`). A wave of one slot, or one simultaneous pair, never applies it, so it has no effect to observe.',
    wouldSettle: 'nothing: the engine ignores it, so any value flies the same',
  },
  'off-screen-start': {
    title: 'Where an entry starts, when it starts off screen',
    why: "Whatever an enemy does before it first shows trades off against the wave's `at`: an earlier `at` with a longer off-screen lead-in looks the same on screen.",
    wouldSettle: 'nothing in the footage; the visible onset is what can be measured, so match that',
  },
  'crossing-pair-side': {
    title: 'Which side a crossing pair ends on',
    why: 'When the two enemies of a pair cross or touch on the way in, footage of identical sprites does not show whether they crossed or turned back, unless one is shot or told apart near the crossing.',
    wouldSettle: 'a kill or a hit near the crossing, or a pair whose sprites differ',
  },
};

export interface Instance {
  readonly class: UnobservableClass;
  /** The value in question, as a path into the answer. */
  readonly field: string;
  readonly value: unknown;
  /** What in the answer made it apply. */
  readonly detail: string;
  /** Whether a `priors` entry names it. */
  readonly covers: (field: string) => boolean;
}

/** Lower case, no spaces, and no leading `answer.`: the form fields are matched in. */
export function normaliseField(field: string): string {
  return field
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/^answer\./, '');
}

/**
 * Whether a `priors` field names wave `index` and, after it, something `rest`
 * matches. The wave may be named as `stage.waves[3]`, `stage.waves.3`, or as a set:
 * `[*]`, `[i]`, `[]`, `[0,3]`, `[1-3]`.
 */
export function namesWave(field: string, index: number, rest: RegExp): boolean {
  const match = /^stage\.waves(?:\[([^\]]*)\]|\.(\d+|\*))(.*)$/.exec(normaliseField(field));
  if (match === null) return false;
  const selector = match[1] ?? match[2] ?? '';
  const tail = match[3] ?? '';
  const all = selector === '' || selector === '*' || /^[a-z]$/.test(selector);
  const named =
    all ||
    selector.split(',').some((part) => {
      const range = /^(\d+)-(\d+)$/.exec(part);
      if (range !== null) return Number(range[1]) <= index && index <= Number(range[2]);
      return part === String(index);
    });
  return named && rest.test(tail);
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether a wave's slot list ever applies `spacing`: some slot after the first not paired with its predecessor. */
export function appliesSpacing(slots: readonly unknown[]): boolean {
  return slots.some((slot, index) => {
    if (index === 0) return false;
    const trailing = isRecord(slot) && slot['trailing'] === true;
    const paired = index % 2 === 1 && !trailing;
    return !paired;
  });
}

/** Steps an entry path spends wholly off screen before it first shows, in either mirror sense. */
export function offScreenSteps(doc: unknown, mirrors: readonly boolean[]): number | undefined {
  const parsed = pathSchema.safeParse(doc);
  if (!parsed.success || parsed.data.start === undefined) return undefined;
  let most = 0;
  for (const mirror of mirrors) {
    let compiled;
    try {
      compiled = compilePath(parsed.data, { mirror, slot: [104, 80] });
    } catch {
      return undefined;
    }
    const limit = Math.min(600, Math.ceil(compiled.totalFrames));
    let first = limit;
    for (let frame = 0; frame <= limit; frame += 1) {
      if (onScreen(samplePath(compiled, frame))) {
        first = frame;
        break;
      }
    }
    most = Math.max(most, first);
  }
  return most;
}

/** Pairs in one wave whose lanes cross or come within `touchPx` of each other while both are entering. */
export function meetingPairs(flight: Flight, wave: number, touchPx = 10): number[][] {
  const ids = [
    ...new Set(
      flight.frames
        .flat()
        .filter((snap) => snap.wave === wave)
        .map((snap) => snap.id),
    ),
  ].sort((a, b) => a - b);
  const met: number[][] = [];
  for (let k = 0; k + 1 < ids.length; k += 2) {
    const a = ids[k] ?? -1;
    const b = ids[k + 1] ?? -1;
    let sign = 0;
    let meets = false;
    for (const frame of flight.frames) {
      const p = frame.find((snap) => snap.id === a);
      const q = frame.find((snap) => snap.id === b);
      if (p === undefined || q === undefined) continue;
      if (p.state !== 'entering' || q.state !== 'entering' || !onScreen(p) || !onScreen(q))
        continue;
      const dx = p.x - q.x;
      const now = Math.sign(dx);
      if (sign !== 0 && now !== 0 && now !== sign) meets = true;
      if (now !== 0) sign = now;
      if (Math.hypot(dx, p.y - q.y) < touchPx) meets = true;
      if (meets) break;
    }
    if (meets) met.push([a, b]);
  }
  return met;
}

/**
 * Every unobservable value this answer states.
 *
 * `paths` is the assembled pack's path documents by id, which includes any base
 * path a wave names. `flight` is the assembled stage flown with the dives held
 * off. Without it crossing pairs are not looked for, and the report says so.
 */
export function unobservableInstances(
  answer: Answer,
  paths: ReadonlyMap<string, unknown>,
  stepsPerFrame: number,
  flight?: Flight,
): Instance[] {
  const out: Instance[] = [];
  out.push({
    class: 'captive-slots',
    field: 'formation.captiveSlots',
    value: answer.formation['captiveSlots'] ?? [],
    detail: 'every answer states captive slots, even if there are none',
    covers: (field) => normaliseField(field).includes('captiveslots'),
  });

  answer.stage.waves.forEach((wave, index) => {
    const slots = Array.isArray(wave['slots']) ? (wave['slots'] as unknown[]) : [];
    if (!appliesSpacing(slots)) {
      out.push({
        class: 'lone-pair-spacing',
        field: `stage.waves[${String(index)}].spacing`,
        value: wave['spacing'] ?? 0,
        detail: `wave ${String(index)} has ${String(slots.length)} slot(s) launching as one pair at most`,
        covers: (field) => namesWave(field, index, /spacing/),
      });
    }
    const pathId = typeof wave['entryPath'] === 'string' ? wave['entryPath'] : undefined;
    if (pathId !== undefined) {
      const mirrors = [...new Set(slots.map((slot) => isRecord(slot) && slot['mirror'] === true))];
      const steps = offScreenSteps(paths.get(pathId), mirrors.length > 0 ? mirrors : [false]);
      if (steps !== undefined && steps >= stepsPerFrame) {
        const doc = paths.get(pathId);
        out.push({
          class: 'off-screen-start',
          field: `stage.waves[${String(index)}].at`,
          value: { at: wave['at'], start: isRecord(doc) ? doc['start'] : undefined },
          detail: `wave ${String(index)}'s path ${pathId} spends ${String(steps)} steps wholly off screen before it shows`,
          covers: (field) =>
            namesWave(field, index, /^\.at\b|start/) ||
            new RegExp(`^paths(?:\\.|\\[")${escapeRegExp(pathId.toLowerCase())}\\b.*start`).test(
              normaliseField(field),
            ),
        });
      }
    }
    if (flight !== undefined) {
      const pairs = meetingPairs(flight, index);
      if (pairs.length > 0) {
        out.push({
          class: 'crossing-pair-side',
          field: `stage.waves[${String(index)}].slots[].home`,
          value: slots.map((slot) => (isRecord(slot) ? slot['home'] : undefined)),
          detail: `${String(pairs.length)} pair(s) of wave ${String(index)} cross or touch on the way in, as your stage flies`,
          covers: (field) => namesWave(field, index, /home|side|cross|slot|mirror/),
        });
      }
    }
  });
  return out;
}

export interface Coverage {
  readonly instance: Instance;
  readonly prior: Prior | undefined;
}

/** Which instances a `priors` list covers. */
export function coverage(
  instances: readonly Instance[],
  priors: readonly Prior[] = [],
): Coverage[] {
  return instances.map((instance) => ({
    instance,
    prior: priors.find((prior) => instance.covers(prior.field)),
  }));
}

/** The missing entries as a section of a repair message, or nothing when every one is there. */
export function priorsFeedback(covered: readonly Coverage[]): string | undefined {
  const missing = covered.filter((each) => each.prior === undefined);
  if (missing.length === 0) return undefined;
  return [
    'Your answer states values that footage like this cannot settle, and does not list them in `priors`:',
    ...missing.map(
      ({ instance }) =>
        `- \`${instance.field}\` (${CLASS_TEXT[instance.class].title.toLowerCase()}): ${instance.detail}.`,
    ),
    '',
    'Add a `priors` entry for each: `{ "field": "<that path>", "basis": "prior" | "inferred" | "observed", "value": <your value>, "why": "...", "wouldSettle": "..." }`.',
    'Keep the values unless you find a reason to change them; this is about saying what each one rests on.',
  ].join('\n');
}

/** The report a reader of a run gets: every instance, whether it was marked, and on what basis. */
export function unobservableReport(covered: readonly Coverage[], crossingChecked: boolean): string {
  const lines = [
    '| Field | Class | Value | Marked | Basis | Why (the model) |',
    '| ----- | ----- | ----- | ------ | ----- | --------------- |',
  ];
  for (const { instance, prior } of covered) {
    const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    lines.push(
      `| \`${instance.field}\` | ${instance.class} | \`${cell(JSON.stringify(instance.value) ?? '')}\` | ${prior === undefined ? '**no**' : 'yes'} | ${prior?.basis ?? ''} | ${cell(prior?.why ?? '')} |`,
    );
  }
  if (!crossingChecked)
    lines.push('', 'Crossing pairs were not looked for: the stage did not fly.');
  const observed = covered.filter((each) => each.prior?.basis === 'observed');
  if (observed.length > 0) {
    lines.push(
      '',
      `${String(observed.length)} of these the model calls **observed**. Check its reason: footage settles one only when it shows the event the class needs.`,
    );
  }
  return lines.join('\n');
}

/** The task sheet's section on these fields: the prompt text that asks for `priors`. */
export function taskSection(): string {
  const items = UNOBSERVABLE_CLASSES.map((id, index) => {
    const text = CLASS_TEXT[id];
    const which: Record<UnobservableClass, string> = {
      'captive-slots': 'Always list `formation.captiveSlots`, saying whether a capture is shown.',
      'lone-pair-spacing':
        'List `stage.waves[i].spacing` for each wave of one slot or one simultaneous pair.',
      'off-screen-start':
        "List `stage.waves[i].at` (or the path's `start`) for each wave whose path spends more than one video frame wholly off screen before it shows.",
      'crossing-pair-side':
        "List `stage.waves[i].slots[].home` for each wave whose pair lanes cross or touch, saying how you chose each enemy's side.",
    };
    return `${String(index + 1)}. **${text.title}.** ${text.why} ${which[id]}`;
  });
  return [
    '## Values the footage may not settle',
    '',
    'Some values in an answer cannot be read off footage like this, however carefully it is',
    'measured. Give your best value for each anyway (the pack has to load), and list every',
    'one that applies in `priors`: what you based it on, and what would settle it. The',
    'checker works out which apply from your answer and sends back any you leave out.',
    '',
    ...items,
  ].join('\n');
}
