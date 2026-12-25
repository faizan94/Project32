import type { ReviewSummary, Standing } from '@p32/core';
import { expect, it } from 'vitest';
import { homeLists, progressText } from './reviews.ts';

const standing = (patch: Partial<Standing>): Standing => ({
  total: 3,
  accepted: 0,
  sentBack: 0,
  engineer: 0,
  open: [],
  stale: [],
  notCovered: [],
  passed: 0,
  failed: 0,
  notTried: 0,
  unchecked: [],
  canSign: false,
  ...patch,
});
const review = (id: string, day: number, patch: Partial<ReviewSummary> = {}): ReviewSummary => ({
  id,
  title: id,
  base: 'main',
  head: id,
  createdAt: `2026-12-0${day}`,
  state: 'open',
  ...patch,
});

const all = [
  review('decided', 9, { standing: standing({ canSign: true }) }),
  review('open', 2, { standing: standing({ open: ['a'] }) }),
  review('failed', 1, { standing: standing({ failed: 1 }) }),
  review('signed', 3, { state: 'approved' }),
  review('newer', 5, { standing: standing({ open: ['a'] }) }),
  review('back', 4, { state: 'rejected' }),
];

it('puts a failed change first, then open ones, then the newest', () => {
  const { needsYou, done } = homeLists(all);
  expect(needsYou.map(({ id }) => id)).toEqual(['failed', 'newer', 'open', 'decided']);
  expect(done.map(({ id }) => id)).toEqual(['back', 'signed']);
  expect(homeLists(all.toReversed())).toEqual({ needsYou, done });
});

it('brings a closed change back when there is new code', () => {
  const moved = review('moved', 1, { state: 'approved', movedOn: true });
  const { needsYou, done } = homeLists([...all, moved]);
  expect(needsYou.map(({ id }) => id)).toEqual(['failed', 'newer', 'open', 'moved', 'decided']);
  expect(done.map(({ id }) => id)).toEqual(['back', 'signed']);
});

it('says how far a change is', () => {
  const text = (patch: Partial<ReviewSummary>) => progressText(review('x', 1, patch));
  expect(text({})).toBe('Not read yet');
  expect(text({ standing: standing({ open: ['a'] }) })).toBe('2 of 3 decided');
  expect(text({ standing: standing({}) })).toBe('All decided');
  expect(text({ standing: standing({ engineer: 1 }) })).toBe('2 of 3 decided');
  expect(text({ standing: standing({ canSign: true }) })).toBe('Ready to sign off');
  expect(text({ problem: 'The branch is gone.' })).toBe('The branch is gone.');
});
