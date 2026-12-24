import { expect, it } from 'vitest';
import { parseDuration } from './motion.ts';
import { nextIndex } from './roving.ts';

it('moves between choices with the keys and goes round at the ends', () => {
  expect(nextIndex('ArrowRight', 0, 3)).toBe(1);
  expect(nextIndex('ArrowDown', 2, 3)).toBe(0);
  expect(nextIndex('ArrowLeft', 0, 3)).toBe(2);
  expect(nextIndex('Home', 2, 3)).toBe(0);
  expect(nextIndex('End', 0, 3)).toBe(2);
  expect(nextIndex('Enter', 0, 3)).toBeNull();
  expect(nextIndex('ArrowRight', -1, 0)).toBeNull();
});

it('reads a CSS time', () => {
  expect(parseDuration(' 220ms')).toBe(220);
  expect(parseDuration('.22s')).toBe(220);
  expect(parseDuration('0ms')).toBe(0);
  expect(parseDuration('0s')).toBe(0);
  expect(parseDuration('')).toBe(0);
});
