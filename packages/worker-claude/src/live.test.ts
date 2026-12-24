// Talks to the real Claude Code with your login. Run with P32_LIVE=1.
import { describe, expect, it } from 'vitest';
import { createClaudeWorker } from './index.ts';

const worker = createClaudeWorker({ defaultModel: 'haiku', timeoutMs: 120_000 });

describe.skipIf(process.env.P32_LIVE !== '1')('live Claude Code', { timeout: 130_000 }, () => {
  it('answers a plain prompt', async () => {
    const result = await worker.run({ prompt: 'Reply with exactly: ok' });
    console.log(`plain: ${result.durationMs} ms`);
    expect(result.text.trim()).toBe('ok');
  });

  it('answers with a schema', async () => {
    const result = await worker.run({
      prompt: 'Give the number two.',
      schema: { type: 'object', properties: { n: { type: 'number' } }, required: ['n'] },
    });
    console.log(`schema: ${result.durationMs} ms`);
    expect(result.data).toEqual({ n: 2 });
  });

  it('streams', async () => {
    const pieces: string[] = [];
    const result = await worker.run({ prompt: 'Count from 1 to 20.' }, (p) => pieces.push(p));
    console.log(`stream: ${result.durationMs} ms, ${pieces.length} pieces`);
    expect(pieces.join('')).toBe(result.text);
  });
});
