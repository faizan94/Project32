import { type Box, indexMap, type MapDoc } from '@p32/core';
import { expect, it } from 'vitest';
import { underlyingLines } from './underlying.ts';

const box = (id: string, kind: 'group' | 'file', parentId: string | null): Box => ({
  id,
  kind,
  parentId,
  floor: 'code',
  title: id,
  summary: '',
  path: id,
  fileCount: 1,
  lineCount: 1,
});

it('finds the imports between two groups, in one direction', () => {
  const line = (from: string, to: string) => ({
    id: `${from}${to}`,
    from,
    to,
    kind: 'import' as const,
    weight: 1,
  });
  const map: MapDoc = {
    schema: 1,
    boxes: [
      box('A', 'group', null),
      box('B', 'group', null),
      box('a1', 'file', 'A'),
      box('b1', 'file', 'B'),
    ],
    lines: [line('a1', 'b1'), line('b1', 'a1')],
  };
  const found = underlyingLines(map, indexMap(map), { kind: 'import', from: 'A', to: 'B' });
  expect(found.map((l) => l.id)).toEqual(['a1b1']);
});
