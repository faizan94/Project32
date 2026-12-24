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
const titles = (selected: string | null) =>
  lines.lineActions(index, { boxes, lines: [line] }, selected).map((action) => action.title);

it('reaches every line without a mouse, and draws one from the selected box', () => {
  expect(titles(null)).toEqual(['Show line A to B']);
  expect(titles('a')).toEqual(['Connect A to B', 'Connect A to C', 'Show line A to B']);
  expect(titles('not in this view')).toEqual(['Show line A to B']);
});
