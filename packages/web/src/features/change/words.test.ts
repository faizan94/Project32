import { describe, expect, it } from 'vitest';
import { decided, example, failed, passed, point, standing, stateOf } from './fixtures.ts';
import {
  endStep,
  engineerQuestion,
  factsOf,
  finishMessage,
  gaveText,
  lookAgainText,
  readValue,
  shouldBeText,
  signOffText,
  topLine,
} from './words.ts';

describe('the end of a review', () => {
  const step = (more: Parameters<typeof standing>[0], baseMoved?: { from: string; to: string }) =>
    endStep({ standing: standing(more), ...(baseMoved && { baseMoved }) });

  it('counts what is still to decide, and has no button yet', () => {
    expect(step({ open: ['a', 'b', 'c'] })).toEqual({
      line: '3 points left to decide.',
      action: null,
      blocked: '',
    });
  });
  it('can finish as soon as one point needs changes, also with points undecided', () => {
    expect(step({ open: ['a'], sentBack: 2 })).toMatchObject({
      line: '1 point left to decide. 2 need changes.',
      action: 'finish',
    });
    expect(step({ sentBack: 1, engineer: 1 }).line).toBe(
      'You decided all 3. 1 needs changes. 1 needs an engineer.',
    );
  });
  it('says that it cannot be signed off while a point waits for an engineer', () => {
    expect(step({ engineer: 1 })).toMatchObject({
      line: 'You decided all 3. 1 needs an engineer. You cannot sign off yet.',
      action: null,
    });
  });
  it('signs off when all are accepted', () => {
    expect(step({ accepted: 3, canSign: true })).toEqual({
      line: 'All 3 accepted.',
      action: 'sign-off',
      blocked: '',
    });
  });
  it('waits while the base has moved, and has nothing without points', () => {
    expect(step({ accepted: 3, canSign: true }, { from: 'a', to: 'b' }).blocked).toContain(
      'compare with',
    );
    expect(step({ total: 0 })).toEqual({ line: '', action: null, blocked: '' });
  });
});

it('says in one line how the change stands, with no fixed size', () => {
  expect(
    topLine(65, [
      { group: 'failed', count: 1 },
      { group: 'problem', count: 2 },
      { group: 'unchecked', count: 5 },
    ]),
  ).toBe('65 files changed. 8 points: 1 failed, 2 possible problems, 5 not checked.');
  expect(topLine(1, [{ group: 'passed', count: 1 }])).toBe(
    '1 file changed. 1 point: 1 with examples passed.',
  );
  expect(topLine(2, [])).toBe('2 files changed. 0 points.');
});

describe('what is known about a point', () => {
  const a = point('a');
  const texts = (of: typeof a, more: Parameters<typeof stateOf>[1] = {}) =>
    factsOf(of, stateOf([of], more)).map(({ text, guess }) => (guess ? `${text}?` : text));
  it('says that nobody checked it, never that it is fine', () =>
    expect(texts(a)).toEqual(['Not checked']));
  it('counts what failed and what passed, the failure first', () => {
    const more = {
      review: { examples: [example('x', 'a'), example('y', 'a'), example('z', 'a')] },
      outcomes: { x: passed, y: failed },
    };
    expect(texts(a, more)).toEqual(['1 example failed', '1 example passed', '1 example not run']);
  });
  it('marks a guess of the AI as one', () => {
    expect(texts(point('a', { serious: true, worry: 'x' }))).toContain('Possible problem?');
    expect(texts(point('a', { kind: 'extra' }))).toContain('Not asked for?');
  });
  it('states a deleted check as a fact', () => {
    const check = point('check', { by: 'tool', kind: 'check', serious: true });
    expect(texts(check)).toEqual(['A check was deleted or changed']);
  });
  it('says when the person set the value, and when the sentence is about older code', () => {
    const more = { review: { examples: [example('x', 'a', { by: 'person' })] }, outOfDate: ['a'] };
    expect(texts(a, more)).toEqual([
      'Out of date',
      '1 example not run',
      'You set what it should be',
    ]);
  });
});

it('says why a decision no longer counts', () => {
  expect(lookAgainText(['code'])).toBe('Look again: the code changed after you decided.');
  expect(lookAgainText(['examples', 'request'])).toContain(
    'an example changed and you changed what you asked for',
  );
  expect(lookAgainText()).toContain('something changed');
});

describe('what goes out of the app as text', () => {
  const sentBack = point('a', { decision: decided('sent back', 'Month two is billed.') });
  const asked = point('b', { decision: decided('engineer', 'Is the limit right?') });
  it('lists what needs changes, the questions and what failed', () => {
    const state = stateOf([sentBack, asked, point('c')], {
      review: { examples: [example('x', 'a')] },
      outcomes: { x: failed },
      standing: standing({ open: ['c'], sentBack: 1, engineer: 1 }),
    });
    expect(finishMessage(state)).toBe(
      [
        '"Pay per use" needs changes.',
        'Needs changes:\n- Point a\n  Month two is billed.',
        'Questions for an engineer:\n- Point b\n  Is the limit right?',
        'Examples that failed:\n- Month two, no use Should be 0, is 300.',
        '1 point was not decided.',
      ].join('\n\n'),
    );
  });
  it('leaves a failed example out of the message when the person accepted its point', () => {
    const fine = point('a', { decision: decided('accepted', 'We want that.') });
    const other = point('b', { decision: decided('sent back', 'Wrong.') });
    const state = stateOf([fine, other], {
      review: { examples: [example('x', 'a')] },
      outcomes: { x: failed },
      standing: standing({ sentBack: 1, accepted: 1 }),
    });
    expect(finishMessage(state)).not.toContain('Examples that failed');
  });
  it('names what was not checked and every possible problem before signing off', () => {
    const risky = point('b', { serious: true, worry: 'Anyone may read it.' });
    const state = stateOf([point('a'), risky], {
      standing: standing({ total: 2, accepted: 2, unchecked: ['a'], canSign: true }),
    });
    const text = signOffText(state);
    expect(text).toContain('No example checked these:\n- Point a');
    expect(text).toContain(
      'Possible problems, each one an AI guess:\n- Point b\n  Anyone may read',
    );
    expect(text).toContain('Nothing is released or sent.');
  });
  it('writes the question for an engineer with the files', () =>
    expect(engineerQuestion('Pay per use', asked)).toBe(
      'Question about "Pay per use":\nPoint b\nIs the limit right?\nFiles: b.ts',
    ));
});

describe('values', () => {
  it('shows what each side gave', () => {
    expect(gaveText(failed.head)).toEqual({ text: '300' });
    expect(gaveText(failed.base)).toEqual({ text: 'no value', why: 'did not exist' });
    expect(gaveText(undefined)).toEqual({ text: 'not run' });
  });
  it('does not show what it should be while the AI has two answers', () => {
    expect(shouldBeText(example('x', 'a', { expected: 300, blind: 0 }), undefined)).toBe(
      'not decided',
    );
    expect(shouldBeText(example('x', 'a', { sameAsBefore: true }), undefined)).toBe(
      'the same as before',
    );
    expect(shouldBeText(example('x', 'a', { expected: true }), undefined)).toBe('Yes');
  });
  it('reads typed text as the kind of value it is compared with', () => {
    expect(readValue(' 0 ', 300)).toBe(0);
    expect(readValue('0', 'refused')).toBe('0');
    expect(readValue('true', false)).toBe(true);
    expect(readValue('No', true)).toBe(false);
    expect(readValue('nothing', 3)).toBeNull();
  });
});
