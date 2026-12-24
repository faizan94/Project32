import type { Box } from '@p32/core';
import { expect, it } from 'vitest';
import { groupsToDescribe, isUndescribed } from './describe.ts';

const box = (id: string, parentId: string | null, summary = ''): Box => ({
  id,
  parentId,
  summary,
  floor: 'code',
  kind: parentId === null ? 'goal' : 'file',
  title: id,
  path: id,
  fileCount: 1,
  lineCount: 1,
});

it('asks once per group, and never about goals or frames', () => {
  const view = { boxes: [box('b', 'q'), box('a', 'p'), box('c', 'q'), box('g', null)], lines: [] };
  expect(groupsToDescribe(view)).toEqual(['p', 'q']);
  expect(groupsToDescribe({ ...view, frames: { sections: [], files: {} } })).toEqual([]);
});
it('offers to describe a view until the AI did it once', () => {
  const boxes = [box('a', 'p', 'Sends mail'), box('b', 'p')];
  expect(isUndescribed({ boxes, lines: [] })).toBe(true);
  expect(isUndescribed({ boxes, lines: [] }, ['a'])).toBe(false);
  expect(isUndescribed({ boxes: boxes.slice(0, 1), lines: [] })).toBe(false);
});
