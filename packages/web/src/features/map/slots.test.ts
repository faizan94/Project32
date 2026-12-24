import { lineId, type ViewLine } from '@p32/core';
import { expect, it } from 'vitest';
import { spreadLines } from './slots.ts';

const at = (x: number, y: number) => ({ x, y, width: 100, height: 50 });
const line = (from: string, to: string): ViewLine => ({
  id: lineId(from, to, 'import'),
  from,
  to,
  kind: 'import',
  weight: 1,
});

it('gives lines on one side their own place, in the order of the other boxes', () => {
  const rects = new Map([
    ['top', at(100, 0)],
    ['left', at(0, 200)],
    ['right', at(200, 200)],
  ]);
  const toRight = line('top', 'right');
  const toLeft = line('top', 'left');
  const back = line('left', 'top');
  const slots = spreadLines([toRight, toLeft, back], rects);
  const place = (id: string, end: 'from' | 'to') => slots.get(id)?.[end] ?? 0;
  expect(place(toRight.id, 'from')).toBe(0.75);
  expect(place(toLeft.id, 'from')).toBeLessThan(0.75);
  expect(place(toLeft.id, 'from')).not.toBe(place(back.id, 'to'));
});
