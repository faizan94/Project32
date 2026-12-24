import type { ReviewSummary, Standing } from '@p32/core';
import { expect, it } from 'vitest';
import { homeLists, pickedOf, progressText } from './reviews.ts';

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

it('starts at the first change that needs the person, and never at a finished one', () => {
  const lists = homeLists(all);
  expect(pickedOf(lists, null)?.id).toBe('failed');
  expect(pickedOf(lists, 'signed')?.id).toBe('signed');
  expect(pickedOf(lists, 'gone')?.id).toBe('failed');
  expect(pickedOf({ needsYou: [], done: lists.done }, null)).toBeUndefined();
});

it('says how far a change is', () => {
  const text = (patch: Partial<ReviewSummary>) => progressText(review('x', 1, patch));
  expect(text({})).toBe('Not started');
  expect(text({ standing: standing({ open: ['a'] }) })).toBe('2 of 3 decided');
  expect(text({ standing: standing({}) })).toBe('All decided');
  expect(text({ standing: standing({ canSign: true }) })).toBe('Ready to sign');
  expect(text({ problem: 'The branch is gone.' })).toBe('The branch is gone.');
});
