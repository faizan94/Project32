import type { ChatMessage, ChatRequest, StreamEvent } from '@p32/core';
import { create } from 'zustand';
import { api, errorText } from '../../api/client.ts';

export interface Thread {
  messages: ChatMessage[];
  /** The answer that is being written, or null. */
  answer: string | null;
  error: string;
}

export const emptyThread: Thread = { messages: [], answer: null, error: '' };

/** Adds the next piece of the answer. */
export function applyEvent(thread: Thread, event: StreamEvent): Thread {
  if (event.type === 'text') return { ...thread, answer: (thread.answer ?? '') + event.text };
  if (event.type === 'error') return { ...finish(thread), error: event.message };
  return event.type === 'done' ? finish(thread) : thread;
}

/** Moves the written text into the messages, also when it was stopped half way. */
export function finish(thread: Thread): Thread {
  const messages: ChatMessage[] = thread.answer
    ? [...thread.messages, { role: 'assistant', text: thread.answer }]
    : thread.messages;
  return { ...thread, messages, answer: null };
}

/** One thread per box and review. Kept while the page is open. */
export const useThreads = create<Record<string, Thread>>(() => ({}));
const running = new Map<string, AbortController>();

export const threadKey = (boxId: string, reviewId: string | undefined): string =>
  `${reviewId ?? ''}|${boxId}`;

const update = (key: string, change: (thread: Thread) => Thread): void =>
  useThreads.setState((threads) => ({ [key]: change(threads[key] ?? emptyThread) }));

export async function sendMessage(
  key: string,
  text: string,
  about: Omit<ChatRequest, 'messages'>,
): Promise<void> {
  const history = useThreads.getState()[key]?.messages ?? [];
  // After a failed answer the last message is still a question. Keep only the new one.
  const kept = history.at(-1)?.role === 'user' ? history.slice(0, -1) : history;
  const messages: ChatMessage[] = [...kept, { role: 'user', text }];
  const controller = new AbortController();
  running.set(key, controller);
  update(key, () => ({ messages, answer: '', error: '' }));
  try {
    for await (const event of api.chat({ ...about, messages }, controller.signal)) {
      update(key, (thread) => applyEvent(thread, event));
    }
    update(key, finish);
  } catch (error) {
    const message = controller.signal.aborted ? '' : errorText(error);
    update(key, (thread) => ({ ...finish(thread), error: message }));
  }
}

export const stopAnswer = (key: string): void => running.get(key)?.abort();
export const clearThread = (key: string): void => update(key, () => emptyThread);
