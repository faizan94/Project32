import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as Ask from '../../design/ask.tsx';
import { stubWindow } from '../../test/window.ts';
import { decided, evidence, example, failed, point, standing, stateOf } from './fixtures.ts';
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

it('finishes with the message for whoever made the change, and says nothing is sent', async () => {
  const close = vi.fn();
  const decision = decided('sent back', 'Wrong');
  const state = stateOf([point('a', { decision })], { standing: standing({ sentBack: 1 }) });
  const asked = questions.askFinish({ close } as unknown as ReviewActions, state);
  expect(dialog.openQuestion()?.body).toContain('Nothing is sent from here.');
  expect(dialog.openQuestion()?.text).toContain('- Point a\n  Wrong');
  dialog.confirmAnswer();
  await asked;
  expect(close).toHaveBeenCalledWith(state.version, {
    verdict: 'rejected',
    note: '"Pay per use" needs changes.\n\nNeeds changes:\n- Point a\n  Wrong',
  });
});

it('says what signing off does, and does nothing when the person cancels', async () => {
  const close = vi.fn();
  const state = stateOf([point('a', { decision: decided('accepted') })], {
    standing: standing({ total: 1, accepted: 1, canSign: true, unchecked: ['a'] }),
  });
  const asked = questions.askSignOff({ close } as unknown as ReviewActions, state);
  expect(dialog.openQuestion()?.body).toContain('No example checked these:\n- Point a');
  expect(dialog.openQuestion()?.body).toContain('Nothing is released or sent.');
  dialog.cancelAnswer();
  await asked;
  expect(close).not.toHaveBeenCalled();
});

it('says what running means before it runs from the command list', async () => {
  const asked = questions.askRun(7);
  expect(dialog.openQuestion()?.body).toContain('it is not fully closed off');
  dialog.cancelAnswer();
  expect(await asked).toBe(false);
});

it('asks what the person asked for before the AI reads the change', async () => {
  const edit = vi.fn();
  const review = { ...stateOf(undefined).review, intent: '' };
  const asked = questions.readChange({ edit } as unknown as ReviewActions, review, undefined);
  expect(dialog.openQuestion()?.title).toBe('What did you ask for?');
  dialog.cancelAnswer();
  await asked;
  expect(edit).not.toHaveBeenCalled();
});
