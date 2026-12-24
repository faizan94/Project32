import { type Box, lineId, REST_PART, type ViewLine } from '@p32/core';
import { expect, it } from 'vitest';
import { partNotes } from './partNotes.ts';

const box = (id: string): Box => ({
  id,
  floor: 'business',
  kind: 'part',
  parentId: null,
  title: id,
  summary: '',
  path: '',
  fileCount: 1,
  lineCount: 1,
});
const line = (from: string, to: string, change?: ViewLine['change']): ViewLine => ({
  id: lineId(from, to, 'import'),
  from,
  to,
  kind: 'import',
  weight: 1,
  ...(change ? { change } : {}),
});

it('says which parts nothing uses, also when the change took the last use away', () => {
  const view = {
    boxes: ['a', 'b', 'c', REST_PART].map(box),
    lines: [line('a', 'b'), line('a', 'c', 'removed')],
  };
  expect(partNotes(view, '')).toEqual({
    a: 'No other part uses this.',
    c: 'No other part uses this.',
  });
  expect(partNotes(view, '1 Go file was not read.').a).toBe(
    'No other part uses this. 1 Go file was not read.',
  );
});
