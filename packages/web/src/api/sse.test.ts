import type { StreamEvent } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { readEvents } from './sse.ts';

function streamOf(pieces: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
      controller.close();
    },
  });
}

async function collect(pieces: string[]): Promise<StreamEvent[]> {
  const events: StreamEvent[] = [];
  for await (const event of readEvents(streamOf(pieces))) events.push(event);
  return events;
}

describe('readEvents', () => {
  it('reads events that are cut in the middle', async () => {
    const events = await collect([
      'data: {"type":"te',
      'xt","text":"hi"}\n',
      '\ndata: {"type":"done"}\n\n',
    ]);
    expect(events).toEqual([{ type: 'text', text: 'hi' }, { type: 'done' }]);
  });
  it('skips comments and reads a last event without a blank line', async () => {
    expect(await collect([': ping\r\n\r\ndata: {"type":"done"}'])).toEqual([{ type: 'done' }]);
  });
});
