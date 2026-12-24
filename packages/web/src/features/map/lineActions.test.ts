import { type Box, indexMap, lineId } from '@p32/core';
import { beforeAll, expect, it } from 'vitest';
import { stubWindow } from '../../test/window.ts';
import type * as LineActions from './lineActions.ts';

let lines: typeof LineActions;
beforeAll(async () => {
  stubWindow();
  lines = await import('./lineActions.ts');
});

const boxes = ['a', 'b', 'c'].map((id): Box => ({
  id,
  floor: 'architecture',
  kind: 'group',
  parentId: null,
  title: id.toUpperCase(),
  summary: '',
  path: id,
  fileCount: 1,
  lineCount: 1,
}));
const line = {
  id: lineId('a', 'b', 'import'),
  from: 'a',
  to: 'b',
  kind: 'import',
  weight: 1,
} as const;
const index = indexMap({ schema: 1, boxes, lines: [line] });

it('reaches every line without a mouse', () => {
  const actions = lines.lineActions(index, { boxes, lines: [line] });
  expect(actions.map(({ title }) => title)).toEqual(['Show line A to B']);
});
