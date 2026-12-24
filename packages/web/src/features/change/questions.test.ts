import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as Ask from '../../design/ask.tsx';
import { stubWindow } from '../../test/window.ts';
import { evidence, example, failed, point, standing, stateOf } from './fixtures.ts';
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

const bad = evidence(point('a'), {
  examples: [{ example: example('x', 'a'), outcome: failed }],
});

describe('a decision', () => {
  it('accepts without a question when nothing failed', async () => {
    expect(await questions.askNote('accepted', evidence(point('a')))).toBe('');
    expect(dialog.openQuestion()).toBeNull();
  });
  it('needs a note to accept a failed example', async () => {
    const asked = questions.askNote('accepted', bad);
    expect(dialog.confirmAnswer()).toBe(false);
    dialog.typeAnswer('We bill twice on purpose.');
    dialog.confirmAnswer();
    expect(await asked).toBe('We bill twice on purpose.');
  });
  it('is not made when the person cancels', async () => {
    const asked = questions.askNote('sent back', bad);
    dialog.cancelAnswer();
    expect(await asked).toBeNull();
  });
});

it('sends the change back when a point was sent back, and never signs it', async () => {
  const close = vi.fn();
  const decision = { verdict: 'sent back', note: 'Wrong', by: '', at: '', evidence: 'e1' } as const;
  const state = stateOf([point('a', { decision })], { standing: standing({ sentBack: 1 }) });
  const asked = questions.askSign({ close } as unknown as ReviewActions, state);
  expect(dialog.openQuestion()?.text).toContain('Wrong');
  dialog.confirmAnswer();
  await asked;
  expect(close).toHaveBeenCalledWith(state.version, {
    verdict: 'rejected',
    note: '- Point a\n  Wrong',
  });
});

it('says what running means before it runs from the palette', async () => {
  const asked = questions.askRun(7);
  expect(dialog.openQuestion()?.body).toContain('That is not a sandbox.');
  dialog.cancelAnswer();
  expect(await asked).toBe(false);
});

it('asks what the person wanted before the AI reads the change', async () => {
  const edit = vi.fn();
  const review = { ...stateOf(undefined).review, intent: '' };
  const asked = questions.checkChange({ edit } as unknown as ReviewActions, review, undefined);
  expect(dialog.openQuestion()?.title).toBe('What did you want?');
  dialog.cancelAnswer();
  await asked;
  expect(edit).not.toHaveBeenCalled();
});
