import { EMPTY, type Review } from '@p32/core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type * as Ask from '../../design/ask.tsx';
import { stubWindow } from '../../test/window.ts';
import type * as Questions from './questions.ts';
import type { ReviewActions } from './useReviewActions.ts';

let questions: typeof Questions;
let dialog: typeof Ask;
beforeAll(async () => {
  stubWindow();
  questions = await import('./questions.ts');
  dialog = await import('../../design/ask.tsx');
});
afterEach(() => dialog.cancelAnswer());

const settle = vi.fn();
const actions = { settle } as unknown as ReviewActions;
const review = {
  base: { ref: 'main' },
  intent: '',
  files: { 'a.ts': { verdict: 'concern', comment: 'Wrong tax' }, 'b.ts': { verdict: 'ok' } },
} as unknown as Review;

it('asks before clearing verdicts that have a comment', async () => {
  settle.mockClear();
  const asked = questions.askClear(actions, review, ['a.ts', 'b.ts']);
  expect(dialog.openQuestion()?.body).toContain('Wrong tax');
  expect(settle).not.toHaveBeenCalled();
  dialog.confirmAnswer();
  await asked;
  expect(settle).toHaveBeenCalledWith({ paths: ['a.ts', 'b.ts'], verdict: null });
});

it('clears an OK without asking', async () => {
  settle.mockClear();
  await questions.askClear(actions, review, ['b.ts']);
  expect(settle).toHaveBeenCalledOnce();
});

it('shows the comments a concern about a group would replace', () => {
  void questions.askConcern(actions, review, ['a.ts', 'b.ts']);
  expect(dialog.openQuestion()?.body).toContain('Wrong tax');
});

it('asks about code, not a change, when the whole code is reviewed', () => {
  void questions.askIntent(actions, { ...review, base: { ...review.base, ref: EMPTY } });
  expect(dialog.openQuestion()?.title).toBe('What is this code meant to do?');
});
