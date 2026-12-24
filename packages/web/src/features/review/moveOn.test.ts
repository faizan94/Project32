import type { Review, ReviewState } from '@p32/core';
import { expect, it } from 'vitest';
import { undoRequests, whereNext } from './moveOn.ts';

const all = ['a', 'b', 'c', 'd'];

it('goes to the next file without a verdict, around the end', () => {
  expect(whereNext(['b'], ['b'], all, ['a', 'd'])).toBe('d');
  expect(whereNext(['d'], ['d'], all, ['a'])).toBe('a');
  expect(whereNext(['b', 'c'], ['b', 'c'], all, ['a', 'd'])).toBe('d');
});

it('stays when all are done, or when more is on screen than was settled', () => {
  expect(whereNext(['b'], ['b'], all, [])).toBeNull();
  expect(whereNext(['b'], ['b', 'c'], all, ['c'])).toBeNull();
  expect(whereNext(['b'], [], all, ['c'])).toBeNull();
});

it('brings back a verdict from before, but not one on older code', () => {
  const verdict = { verdict: 'concern', comment: 'Wrong tax', at: '' } as const;
  const before = {
    files: { a: { ...verdict, fingerprint: 'v1' }, b: { ...verdict, fingerprint: 'old' } },
  } as unknown as Review;
  const now = { fingerprints: { a: 'v1', b: 'v2', c: 'v1' } } as unknown as ReviewState;
  expect(undoRequests(['a', 'b', 'c'], before, now)).toEqual([
    { paths: ['a', 'b', 'c'], verdict: null },
    { paths: ['a'], verdict: 'concern', comment: 'Wrong tax', fingerprints: { a: 'v1' } },
  ]);
});
