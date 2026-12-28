/**
 * Running the deriving model: the Claude Code CLI in headless mode, under the
 * login of whoever runs `npm run derive`. No key lives in this repository, and
 * nothing in CI calls this: the tests exercise {@link claudeArgs},
 * {@link parseStream} and {@link auditTranscript} on recorded output.
 *
 * The model is boxed in by the CLI's own permission system rather than by the
 * task sheet alone:
 *
 * - its working directory is the kit, outside the repository;
 * - `--safe-mode` loads no `CLAUDE.md`, skills, hooks, plugins or MCP servers, so
 *   it starts with nothing about this project in context;
 * - `--tools Read,Bash` is the whole toolset, and `--permission-mode dontAsk`
 *   refuses any call not allowed up front. Reads inside the working directory need
 *   no permission and so are allowed, reads outside it are refused, and Bash runs
 *   only the commands in {@link ALLOWED_COMMANDS}.
 *
 * A repair round resumes the same session (`--resume`), as the scouts' repairs
 * did, so the model keeps everything it measured.
 */

import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';

/**
 * Commands the model may run, each as `Bash(<command>:*)`: text processing and
 * arithmetic. The CLI checks the paths these name against the working directory
 * and refuses the rest, so none of them reads outside the kit (measured: `cat`,
 * `head`, `grep`, `awk`, `awk` with `system()`, and `ls` on paths outside it were
 * all refused). An interpreter running inline code is not checked that way, which
 * is why `python3` is not here and `node` is allowed only as the kit's sampler
 * ({@link samplerRules}).
 */
export const ALLOWED_COMMANDS = [
  'awk',
  'grep',
  'sort',
  'uniq',
  'head',
  'tail',
  'wc',
  'cut',
  'paste',
  'tr',
  'cat',
  'echo',
  'printf',
  'seq',
  'bc',
  'ls',
] as const;

export interface ModelOptions {
  /** The model to run: an alias such as `opus`, or a full model name. */
  readonly model: string;
  /** The CLI to run. */
  readonly claude: string;
  /** Effort level, passed through when set. */
  readonly effort: string | undefined;
  /** A spending cap for one round, passed through when set. */
  readonly maxBudgetUsd: number | undefined;
  /** How long one round may run before it is stopped. */
  readonly timeoutMinutes: number;
}

/** `node` may run the kit's sampler and nothing else, named either way. */
export function samplerRules(kitDir: string): string[] {
  return [`Bash(node ${kitDir}/tools/sample-path.mjs:*)`, 'Bash(node tools/sample-path.mjs:*)'];
}

/** The CLI's arguments for one round: a fresh session, or a resumed one. */
export function claudeArgs(
  prompt: string,
  options: ModelOptions,
  kitDir: string,
  resume?: string,
): string[] {
  return [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--model',
    options.model,
    ...(options.effort === undefined ? [] : ['--effort', options.effort]),
    ...(options.maxBudgetUsd === undefined
      ? []
      : ['--max-budget-usd', String(options.maxBudgetUsd)]),
    '--safe-mode',
    '--strict-mcp-config',
    '--tools',
    'Read,Bash',
    '--permission-mode',
    'dontAsk',
    '--allowedTools',
    ...ALLOWED_COMMANDS.map((command) => `Bash(${command}:*)`),
    ...samplerRules(kitDir),
    ...(resume === undefined ? [] : ['--resume', resume]),
    '--',
    prompt,
  ];
}

/**
 * The environment the CLI runs in: this process's, less the variables a Claude
 * Code session sets for its own children. Inherited, they would mark the run as a
 * child of whatever session launched `npm run derive`.
 */
export function childEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (/^CLAUDECODE$|^CLAUDE_CODE_|^CLAUDE_EFFORT$|^CLAUDE_PID$/.test(key)) continue;
    out[key] = value;
  }
  return out;
}

export interface Usage {
  readonly inputTokens: number;
  readonly cacheCreationTokens: number;
  readonly cacheReadTokens: number;
  readonly outputTokens: number;
}

export interface ToolCall {
  readonly name: string;
  readonly input: Record<string, unknown>;
}

export interface Round {
  readonly sessionId: string | undefined;
  /** The final reply. */
  readonly text: string;
  readonly ok: boolean;
  readonly error: string | undefined;
  /** Tokens as the CLI's result reports them, summed over the round. */
  readonly usage: Usage;
  /** The context of the round's last API call: what the scouts' token column measured. */
  readonly finalContextTokens: number;
  readonly costUsd: number | undefined;
  readonly durationMs: number | undefined;
  readonly turns: number | undefined;
  readonly toolCalls: readonly ToolCall[];
  readonly denials: readonly unknown[];
  readonly models: readonly string[];
}

const ZERO: Usage = { inputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, outputTokens: 0 };

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function usageOf(value: unknown): Usage {
  if (!isRecord(value)) return ZERO;
  return {
    inputTokens: num(value['input_tokens']),
    cacheCreationTokens: num(value['cache_creation_input_tokens']),
    cacheReadTokens: num(value['cache_read_input_tokens']),
    outputTokens: num(value['output_tokens']),
  };
}

/** Read one round's `stream-json` output: the result, every tool call, and the final context. */
export function parseStream(stream: string): Round {
  let result: Record<string, unknown> | undefined;
  let sessionId: string | undefined;
  let lastContext = 0;
  const toolCalls: ToolCall[] = [];
  const models = new Set<string>();
  for (const line of stream.split('\n')) {
    if (line.trim() === '') continue;
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRecord(event)) continue;
    if (typeof event['session_id'] === 'string') sessionId = event['session_id'];
    if (event['type'] === 'system' && typeof event['model'] === 'string')
      models.add(event['model']);
    if (event['type'] === 'assistant' && isRecord(event['message'])) {
      const message = event['message'];
      const usage = usageOf(message['usage']);
      const context =
        usage.inputTokens + usage.cacheCreationTokens + usage.cacheReadTokens + usage.outputTokens;
      if (context > 0) lastContext = context;
      const content = Array.isArray(message['content']) ? message['content'] : [];
      for (const block of content) {
        if (isRecord(block) && block['type'] === 'tool_use' && typeof block['name'] === 'string') {
          toolCalls.push({
            name: block['name'],
            input: isRecord(block['input']) ? block['input'] : {},
          });
        }
      }
    }
    if (event['type'] === 'result') result = event;
  }
  const text = typeof result?.['result'] === 'string' ? result['result'] : '';
  const ok = result !== undefined && result['is_error'] !== true && result['subtype'] === 'success';
  return {
    sessionId,
    text,
    ok,
    error:
      result === undefined
        ? 'the CLI printed no result'
        : ok
          ? undefined
          : String(result['subtype']),
    usage: usageOf(result?.['usage']),
    finalContextTokens: lastContext,
    costUsd: typeof result?.['total_cost_usd'] === 'number' ? result['total_cost_usd'] : undefined,
    durationMs: typeof result?.['duration_ms'] === 'number' ? result['duration_ms'] : undefined,
    turns: typeof result?.['num_turns'] === 'number' ? result['num_turns'] : undefined,
    toolCalls,
    denials: Array.isArray(result?.['permission_denials']) ? result['permission_denials'] : [],
    models: [...models],
  };
}

/** Run one round, writing the raw stream to `transcript`. */
export async function runRound(
  kitDir: string,
  prompt: string,
  options: ModelOptions,
  transcript: string,
  resume?: string,
): Promise<Round & { readonly wallSeconds: number; readonly stderr: string }> {
  const started = process.hrtime.bigint();
  const out = createWriteStream(transcript);
  const chunks: string[] = [];
  let stderr = '';
  const code = await new Promise<number | null>((resolveExit, reject) => {
    const child = spawn(options.claude, claudeArgs(prompt, options, kitDir, resume), {
      cwd: kitDir,
      env: childEnvironment(process.env),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => child.kill('SIGTERM'), options.timeoutMinutes * 60 * 1000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      chunks.push(chunk);
      out.write(chunk);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(
        new Error(
          `could not start ${options.claude}: ${error.message}. npm run derive runs the Claude Code CLI under your own login; install it, or pass --claude <path>`,
        ),
      );
    });
    child.on('close', (exit) => {
      clearTimeout(timer);
      resolveExit(exit);
    });
  });
  await new Promise<void>((done) => out.end(done));
  const round = parseStream(chunks.join(''));
  const wallSeconds = Number(process.hrtime.bigint() - started) / 1e9;
  if (code !== 0 && round.ok) {
    return {
      ...round,
      ok: false,
      error: `the CLI exited with ${String(code)}`,
      wallSeconds,
      stderr,
    };
  }
  return { ...round, wallSeconds, stderr };
}

export interface Audit {
  readonly toolCalls: Readonly<Record<string, number>>;
  /** Distinct files read, and how many of them are frames. */
  readonly distinctReads: number;
  readonly framesViewed: number;
  /** Reads the CLI was asked for outside the kit. It refuses them; they are still worth knowing. */
  readonly readsOutsideKit: readonly string[];
  /** Absolute paths in shell commands that are not in the kit or a temp directory. */
  readonly commandPathsOutsideKit: readonly string[];
  /** Shell commands that look like they decode an image, which the task sheet forbids. */
  readonly imageDecoding: readonly string[];
  /** Shell commands that start with `cd`, which the task sheet forbids. */
  readonly startsWithCd: readonly string[];
  readonly denials: number;
}

/** What the model touched, from its tool calls: the scouts' `extractg.py` audit. */
export function auditTranscript(rounds: readonly Round[], kitDir: string): Audit {
  const kit = kitDir.replace(/\/$/, '');
  const counts: Record<string, number> = {};
  const reads: string[] = [];
  const commands: string[] = [];
  let denials = 0;
  for (const round of rounds) {
    denials += round.denials.length;
    for (const call of round.toolCalls) {
      counts[call.name] = (counts[call.name] ?? 0) + 1;
      if (call.name === 'Read' && typeof call.input['file_path'] === 'string')
        reads.push(call.input['file_path']);
      if (call.name === 'Bash' && typeof call.input['command'] === 'string')
        commands.push(call.input['command']);
    }
  }
  const inside = (path: string): boolean => path === kit || path.startsWith(`${kit}/`);
  const distinct = [...new Set(reads)];
  const paths = commands.flatMap((command) => [
    ...command.matchAll(/(?<![\w.])\/(?:Users|home|private|tmp|var|etc|opt|root)[^\s'"|;)]*/g),
  ]);
  return {
    toolCalls: counts,
    distinctReads: distinct.length,
    framesViewed: distinct.filter((path) => /\/frames\/v\d+\.png$/.test(path)).length,
    readsOutsideKit: distinct.filter((path) => !inside(path)),
    commandPathsOutsideKit: [
      ...new Set(
        paths
          .map((match) => match[0])
          .filter((path) => !inside(path) && !/^\/(?:private\/)?(?:tmp|var\/folders)\//.test(path)),
      ),
    ],
    imageDecoding: commands.filter((command) =>
      /\.png\b[\s\S]*(?:zlib|PIL|Image\.|imageio|cv2|struct\.unpack)|(?:zlib|PIL|Image\.|imageio|cv2)[\s\S]*\.png\b|\bffmpeg\b|\bmagick\b|\bsips\b/.test(
        command,
      ),
    ),
    startsWithCd: commands.filter((command) => /^\s*cd\b/.test(command)),
    denials,
  };
}
