import { describe, expect, it } from 'vitest';
import { example, failed, standing } from './fixtures.ts';
import { filesLine, readValue, rightText, gaveText, signStep, triedLine } from './words.ts';

describe('the sign button', () => {
  const step = (more: Parameters<typeof standing>[0], baseMoved?: { from: string; to: string }) =>
    signStep({ standing: standing(more), ...(baseMoved && { baseMoved }) });

  it('counts what is still to decide, also when a point was sent back', () => {
    expect(step({ open: ['a', 'b', 'c'] })).toEqual({ label: '3 points to decide', verdict: null });
    expect(step({ open: ['a'], sentBack: 2 }).label).toBe('1 point to decide');
  });
  it('sends back when one point was sent back', () => {
    expect(step({ sentBack: 2 })).toEqual({ label: 'Send back, 2 points', verdict: 'rejected' });
    expect(step({ sentBack: 1, engineer: 1 }).label).toBe('Send back, 1 point');
  });
  it('waits for an engineer', () => {
    expect(step({ engineer: 1 })).toEqual({
      label: '1 point waits for an engineer',
      verdict: null,
    });
    expect(step({ engineer: 2 }).label).toBe('2 points wait for an engineer');
  });
  it('signs, and says what failed, was not tried and is in no point', () => {
    const all = { accepted: 3, canSign: true };
    expect(step({ ...all, passed: 4 })).toEqual({ label: 'Sign', verdict: 'approved' });
    expect(step({ ...all, notTried: 2, unchecked: ['a'] }).label).toBe('Sign, 2 not tried');
    expect(step({ ...all, failed: 1, notTried: 2, notCovered: ['x'] }).label).toBe(
      'Sign, 1 failed, 2 not tried, 1 file in no point',
    );
  });
  it('never says a bare "Sign" when there are no examples', () => {
    expect(step({ canSign: true, unchecked: ['a', 'b', 'c'] }).label).toBe(
      'Sign, 3 points not checked',
    );
  });
  it('does nothing while the base has moved, or without points', () => {
    expect(step({ canSign: true }, { from: 'a', to: 'b' }).verdict).toBeNull();
    expect(step({ total: 0 })).toEqual({ label: 'Nothing to sign', verdict: null });
  });
});

it('says that no file is left out, or how many are', () => {
  expect(filesLine(8, { notCovered: [] })).toBe(
    '8 files changed. Every changed file is in a point. A point may not mention everything in its files.',
  );
  expect(filesLine(8, { notCovered: ['a', 'b'] })).toContain('2 in no point.');
});

it('counts the examples and the points without a result', () => {
  expect(triedLine(standing({ passed: 5, failed: 1, unchecked: ['a'] }))).toBe(
    'Examples: 5 passed, 1 failed. 1 of 3 points without a result.',
  );
  expect(triedLine(standing({ unchecked: ['a', 'b', 'c'] }))).toContain('No examples.');
});

describe('values', () => {
  it('shows what each side gave', () => {
    expect(gaveText(failed.head)).toEqual({ text: '300' });
    expect(gaveText(failed.base)).toEqual({ text: 'no value', why: 'did not exist' });
    expect(gaveText(undefined)).toEqual({ text: 'not run' });
  });
  it('does not show a right value while the AI has two answers', () => {
    expect(rightText(example('x', 'a', { expected: 300, blind: 0 }), undefined)).toBe(
      'not decided',
    );
    expect(rightText(example('x', 'a', { sameAsBefore: true }), undefined)).toBe(
      'the same as before',
    );
  });
  it('reads typed text as the kind of value it is compared with', () => {
    expect(readValue(' 0 ', 300)).toBe(0);
    expect(readValue('0', 'refused')).toBe('0');
    expect(readValue('true', false)).toBe(true);
    expect(readValue('nothing', 3)).toBeNull();
  });
});
