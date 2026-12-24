import { expect, it } from 'vitest';
import { endOf, middleOf, roundedPath } from './route.ts';

const points = [
  { x: 0, y: 0 },
  { x: 0, y: 40 },
  { x: 100, y: 40 },
  { x: 100, y: 80 },
];

it('goes through the points with soft corners', () => {
  expect(roundedPath(points)).toBe('M0,0 L0,30 Q0,40 10,40 L90,40 Q100,40 100,50 L100,80');
});
it('finds the middle along the line', () => {
  expect(middleOf(points)).toEqual({ x: 50, y: 40 });
});
it('knows which side of the box the line reaches', () => {
  expect(endOf(points)).toEqual({ x: 100, y: 80, side: 'top' });
  expect(endOf(points.toReversed())).toMatchObject({ side: 'bottom' });
  expect(endOf([])).toBeNull();
});
