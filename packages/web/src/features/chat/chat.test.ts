import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyEvent, emptyThread, finish, sendMessage, type Thread, useThreads } from './chat.ts';

const asked: Thread = { messages: [{ role: 'user', text: 'why?' }], answer: '', error: '' };

describe('chat thread', () => {
  it('collects pieces into one answer', () => {
    let thread = applyEvent(asked, { type: 'text', text: 'Be' });
    thread = applyEvent(thread, { type: 'text', text: 'cause' });
    expect(thread.answer).toBe('Because');
    thread = applyEvent(thread, { type: 'done' });
    expect(thread.answer).toBeNull();
    expect(thread.messages.at(-1)).toEqual({ role: 'assistant', text: 'Because' });
  });
  it('keeps the written part when an error comes', () => {
    const half = applyEvent(asked, { type: 'text', text: 'Be' });
    const failed = applyEvent(half, { type: 'error', message: 'lost' });
    expect(failed.error).toBe('lost');
    expect(failed.messages).toHaveLength(2);
  });
  it('adds no empty answer', () => {
    expect(finish(asked).messages).toHaveLength(1);
    expect(finish(emptyThread)).toEqual(emptyThread);
  });
});

describe('sendMessage', () => {
  afterEach(() => void vi.unstubAllGlobals());
  const answerWith = (body: string) =>
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(body)));

  it('says so when the answer was cut off', async () => {
    answerWith('data: {"type":"text","text":"It is safe unless"}\n\n');
    await sendMessage('cut', 'safe?', { boxId: 'b' });
    const thread = useThreads.getState()['cut'];
    expect(thread?.error).toContain('cut off');
    expect(thread?.messages.at(-1)?.text).toBe('It is safe unless');
  });
  it('has no error when the answer is whole', async () => {
    answerWith('data: {"type":"text","text":"Yes."}\n\ndata: {"type":"done"}\n\n');
    await sendMessage('whole', 'safe?', { boxId: 'b' });
    expect(useThreads.getState()['whole']?.error).toBe('');
  });
});
