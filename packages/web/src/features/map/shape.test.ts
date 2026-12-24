import { expect, it } from 'vitest';
import { shapeOf } from './shape.ts';

it('names the shape of the map area', () => {
  expect(shapeOf(1440, 852)).toBe('wide');
  expect(shapeOf(1120, 852)).toBe('wide');
  expect(shapeOf(704, 720)).toBe('square');
  expect(shapeOf(500, 900)).toBe('tall');
  expect(shapeOf(500, 0)).toBe('wide');
});
