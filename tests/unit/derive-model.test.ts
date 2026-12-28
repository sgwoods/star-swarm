import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  ALLOWED_COMMANDS,
  auditTranscript,
  childEnvironment,
  claudeArgs,
  type ModelOptions,
  parseStream,
} from '../../scripts/derive/model.js';
import { FIXTURES } from './helpers/derive.js';

/**
 * Running the model (`scripts/derive/model.ts`), without running it: the CLI's
 * arguments, its environment, and a recorded `stream-json` round read back. The
 * recording is a real headless session, sanitised, in which the model read a
 * file and a frame in its working directory, ran a command, and was refused a
 * read outside it.
 */

const OPTIONS: ModelOptions = {
  model: 'opus',
  claude: 'claude',
  effort: undefined,
  maxBudgetUsd: undefined,
  timeoutMinutes: 90,
};

describe('the CLI invocation', () => {
  it('boxes the model in: two tools, nothing asked, no project context', () => {
    const args = claudeArgs('go', OPTIONS, '/KIT');
    expect(args.slice(0, 2)).toEqual(['-p', '--output-format']);
    for (const flag of ['--safe-mode', '--strict-mcp-config']) expect(args).toContain(flag);
    expect(args[args.indexOf('--tools') + 1]).toBe('Read,Bash');
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('dontAsk');
    expect(args[args.indexOf('--model') + 1]).toBe('opus');
    expect(args).toContain('Bash(node /KIT/tools/sample-path.mjs:*)');
    expect(args).not.toContain('Bash(node:*)');
    expect(ALLOWED_COMMANDS).not.toContain('python3');
    expect(args.slice(-2)).toEqual(['--', 'go']);
    expect(args).not.toContain('--resume');
  });

  it('resumes a session for a repair round, and passes the optional knobs through', () => {
    const args = claudeArgs('fix', { ...OPTIONS, effort: 'high', maxBudgetUsd: 20 }, '/KIT', 'abc');
    expect(args[args.indexOf('--resume') + 1]).toBe('abc');
    expect(args[args.indexOf('--effort') + 1]).toBe('high');
    expect(args[args.indexOf('--max-budget-usd') + 1]).toBe('20');
  });

  it("drops a parent session's variables from the child's environment", () => {
    const env = childEnvironment({
      PATH: '/bin',
      HOME: '/h',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      CLAUDE_CODE_SESSION_ID: 'x',
    });
    expect(env).toEqual({ PATH: '/bin', HOME: '/h' });
  });
});

describe('a recorded round', () => {
  const round = parseStream(readFileSync(join(FIXTURES, 'round.stream.jsonl'), 'utf8'));

  it('reads the reply, the session, the tokens and the refusals', () => {
    expect(round.ok).toBe(true);
    expect(round.sessionId).toBe('11111111-2222-3333-4444-555555555555');
    expect(round.text).toContain('```json\n{"word": "seven"}\n```');
    expect(round.usage.outputTokens).toBeGreaterThan(0);
    expect(round.usage.cacheReadTokens).toBeGreaterThan(0);
    expect(round.finalContextTokens).toBeGreaterThan(round.usage.outputTokens);
    expect(round.costUsd).toBeGreaterThan(0);
    expect(round.toolCalls.map((call) => call.name)).toEqual(['Read', 'Read', 'Bash', 'Read']);
    expect(round.denials).toHaveLength(1);
  });

  it('audits what the model touched', () => {
    const audit = auditTranscript([round], '/KIT');
    expect(audit.readsOutsideKit).toEqual(['/etc/hosts']);
    expect(audit.framesViewed).toBe(1);
    expect(audit.denials).toBe(1);
    expect(audit.startsWithCd).toEqual([]);
    expect(audit.imageDecoding).toEqual([]);
  });

  it('flags the commands the task sheet forbids', () => {
    const audit = auditTranscript(
      [
        {
          ...round,
          toolCalls: [
            { name: 'Bash', input: { command: 'cd /KIT && ls' } },
            {
              name: 'Bash',
              input: { command: 'python3 -c "import zlib; open(\'/KIT/frames/v001.png\')"' },
            },
            { name: 'Bash', input: { command: 'cat /Users/someone/packs/x.json' } },
          ],
        },
      ],
      '/KIT',
    );
    expect(audit.startsWithCd).toHaveLength(1);
    expect(audit.imageDecoding).toHaveLength(1);
    expect(audit.commandPathsOutsideKit).toEqual(['/Users/someone/packs/x.json']);
  });

  it('reports a round that printed no result as failed', () => {
    const empty = parseStream('');
    expect(empty.ok).toBe(false);
    expect(empty.error).toMatch(/no result/);
  });
});
