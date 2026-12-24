import { indexMap, lineId } from '@p32/core';
import { beforeAll, expect, it } from 'vitest';
import { stubWindow } from '../../test/window.ts';
import type * as LineActions from './lineActions.ts';
import { box, line } from '../../test/boxes.ts';

let actions: typeof LineActions;
beforeAll(async () => {
  stubWindow();
  actions = await import('./lineActions.ts');
});

const boxes = ['A', 'B', 'C'].map((id) => box(id));
const lines = [line('A', 'B')];
const index = indexMap({ schema: 1, boxes, lines });

it('reaches every line without a mouse', () => {
  const found = actions.lineActions(index, { boxes, lines });
  expect(found.map(({ title }) => title)).toEqual(['Show line A to B']);
});
