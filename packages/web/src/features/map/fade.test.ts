import type { Box, MapDiff, MapView } from '@p32/core';
import { expect, it } from 'vitest';
import { brightBoxes } from './fade.ts';

const line = (from: string, to: string) => ({
  id: `${from}${to}`,
  from,
  to,
  kind: 'import' as const,
  weight: 1,
});
const view: MapView = {
  boxes: ['a', 'b', 'c', 'd'].map((id) => ({ id }) as Box),
  lines: [line('a', 'b'), line('b', 'c'), line('d', 'c')],
};
const diff = (boxes: Record<string, string>) =>
  ({
    boxes: Object.fromEntries(Object.entries(boxes).map(([id, status]) => [id, { status }])),
  }) as unknown as MapDiff;

it('keeps changed boxes and their direct neighbours bright', () => {
  expect(brightBoxes(view, diff({ a: 'changed' }))).toEqual(new Set(['a', 'b']));
  expect(brightBoxes(view, diff({ c: 'added', a: 'unchanged' }))).toEqual(new Set(['b', 'c', 'd']));
});
it('fades nothing when nothing here changed', () => {
  expect(brightBoxes(view, diff({ a: 'unchanged' }))).toBeNull();
});
