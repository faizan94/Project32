import { describe, expect, it } from 'vitest';
import { applyEvent, emptyThread, finish, type Thread } from './chat.ts';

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
