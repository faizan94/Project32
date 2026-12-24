import { lineId, REST_PART, type ViewLine } from '@p32/core';
import { expect, it } from 'vitest';
import { partNotes } from './partNotes.ts';
import { box, line } from '../../test/boxes.ts';

it('says which parts nothing uses, also when the change took the last use away', () => {
  const view = {
    boxes: ['a', 'b', 'c', REST_PART].map((id) => box(id)),
    lines: [line('a', 'b'), line('a', 'c', { change: 'removed' })],
  };
  expect(partNotes(view, '')).toEqual({
    a: 'No other part uses this.',
    c: 'No other part uses this.',
  });
  expect(partNotes(view, '1 Go file was not read.').a).toBe(
    'No other part uses this. 1 Go file was not read.',
  );
});
