import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { childEnv, findLaunch } from './command.ts';
import { createClaudeWorker } from './index.ts';

const fake = fileURLToPath(new URL('./fixtures/fake-cli.mjs', import.meta.url));
const worker = createClaudeWorker({ command: fake });
const tricky = 'He said "hi" & left %PATH% ^ | <x>\nline two\r\n\'single\' \\" ünï 漢';

describe('createClaudeWorker', () => {
  it('runs a prompt with the default model', async () => {
    const result = await worker.run({ prompt: 'hello' });
    expect(result).toMatchObject({ text: 'hello', model: 'sonnet' });
    expect(result).not.toHaveProperty('data');
  });

  it('sends a big prompt with quotes and newlines over stdin', async () => {
    const prompt = `${tricky}\n`.repeat(20_000);
    expect((await worker.run({ prompt })).text).toBe(prompt);
  });

  it('streams pieces in order', async () => {
    const pieces: string[] = [];
    const result = await worker.run({ prompt: 'stream' }, (p) => pieces.push(p));
    expect(pieces).toEqual(['one ', 'two ', 'three']);
    expect(result.text).toBe('one two three');
  });

  it('returns data for a schema, keeping quotes intact', async () => {
    const schema = { type: 'object', description: tricky };
    const result = await worker.run({ prompt: 'x', schema });
    expect(result.data).toEqual({ schema, prompt: 'x' });
    expect(result.text).toBe(JSON.stringify(result.data));
  });

  it('passes safe flags, the system prompt and an empty folder', async () => {
    const { text } = await worker.run({ prompt: 'inspect', system: tricky, model: 'haiku' });
    const seen = JSON.parse(text);
    expect(seen.system).toBe(tricky);
    expect(seen.args).toContain('--safe-mode');
    expect(seen.args[seen.args.indexOf('--tools') + 1]).toBe('');
    expect(seen.args[seen.args.indexOf('--model') + 1]).toBe('haiku');
    expect(seen.args).not.toContain('--include-partial-messages');
    expect(seen.cwd).toContain('p32-claude-');
    expect(seen.env).not.toContain('CLAUDECODE');
  });

  it('rejects on a non zero exit', async () => {
    await expect(worker.run({ prompt: 'fail' })).rejects.toThrow(/exit 2.*boom on stderr/);
  });

  it('rejects with the error the CLI reports', async () => {
    await expect(worker.run({ prompt: 'cli-error' })).rejects.toThrow(/Failed to authenticate/);
  });

  it('stops when the signal aborts', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 200);
    const run = worker.run({ prompt: 'hang', signal: controller.signal });
    await expect(run).rejects.toThrow(/cancelled/);
    await expect(worker.run({ prompt: 'x', signal: controller.signal })).rejects.toThrow(
      /cancelled/,
    );
  });

  it('stops after the timeout', async () => {
    const quick = createClaudeWorker({ command: fake, timeoutMs: 300 });
    await expect(quick.run({ prompt: 'hang' })).rejects.toThrow(/did not answer/);
  });

  it('passes on an error thrown by onText', async () => {
    const run = worker.run({ prompt: 'stream' }, () => {
      throw new Error('listener broke');
    });
    await expect(run).rejects.toThrow('listener broke');
  });

  it('checks availability', async () => {
    expect(await worker.check()).toEqual({ available: true, version: '9.9.9' });
    const missing = createClaudeWorker({ command: 'no-such-program-p32' });
    expect(await missing.check()).toMatchObject({ available: false });
  });

  it('lists models and marks the paid one', () => {
    expect(worker.models().map((m) => m.id)).toEqual(['opus', 'sonnet', 'haiku', 'fable']);
    expect(
      worker
        .models()
        .filter((m) => m.paid)
        .map((m) => m.id),
    ).toEqual(['fable']);
  });
});

describe('command', () => {
  it('follows a Windows npm shim to the real program', () => {
    const dir = mkdtempSync(join(tmpdir(), 'p32-shim-'));
    const bin = join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(dir, 'claude.cmd'), '');
    writeFileSync(join(bin, 'claude.exe'), '');
    const expected = { file: join(bin, 'claude.exe'), prefix: [] };
    expect(findLaunch('claude', { PATH: dir }, 'win32')).toEqual(expected);
    expect(findLaunch(join(dir, 'claude.cmd'), {}, 'win32')).toEqual(expected);
    rmSync(dir, { recursive: true, force: true });
  });

  it('drops nesting and API variables, keeps the login ones', () => {
    const env = childEnv({
      CLAUDECODE: '1',
      CLAUDE_CODE_SESSION_ID: 's',
      ANTHROPIC_API_KEY: 'k',
      CLAUDE_CONFIG_DIR: 'c',
      CLAUDE_CODE_OAUTH_TOKEN: 't',
      PATH: 'p',
    });
    expect(Object.keys(env).sort()).toEqual([
      'CLAUDE_CODE_OAUTH_TOKEN',
      'CLAUDE_CONFIG_DIR',
      'PATH',
    ]);
  });
});
