import { expect, it } from 'vitest';
import { curvePoints, endOf, freeSpot, roundedPath } from './route.ts';

const points = [
  { x: 0, y: 0 },
  { x: 0, y: 40 },
  { x: 100, y: 40 },
  { x: 100, y: 80 },
];

it('goes through the points with soft corners', () => {
  expect(roundedPath(points)).toBe('M0,0 L0,30 Q0,40 10,40 L90,40 Q100,40 100,50 L100,80');
});
it('puts the label in the middle, next to a box, or nowhere', () => {
  const size = { width: 20, height: 10 };
  expect(freeSpot(points, size, [])).toEqual({ x: 50, y: 40 });
  const box = { x: 30, y: 30, width: 30, height: 20 };
  const spot = freeSpot(points, size, [box]);
  expect(spot?.x).toBeGreaterThanOrEqual(70);
  expect(freeSpot(points, size, [{ x: -50, y: -50, width: 300, height: 300 }])).toBeNull();
});
it('follows a curve from start to end', () => {
  const line = curvePoints([
    { x: 0, y: 0 },
    { x: 0, y: 50 },
    { x: 100, y: 50 },
    { x: 100, y: 100 },
  ]);
  expect(line[0]).toEqual({ x: 0, y: 0 });
  expect(line[10]).toEqual({ x: 50, y: 50 });
  expect(line.at(-1)).toEqual({ x: 100, y: 100 });
});
it('knows which side of the box the line reaches', () => {
  expect(endOf(points)).toEqual({ x: 100, y: 80, side: 'top' });
  expect(endOf(points.toReversed())).toMatchObject({ side: 'bottom' });
  expect(endOf([])).toBeNull();
});
