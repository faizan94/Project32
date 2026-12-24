import { type Gap, indexMap, type MapDoc, type Part, REST_PART } from '@p32/core';
import { expect, it } from 'vitest';
import { box, line } from '../../test/boxes.ts';
import { gapNotes, isUnread } from './gaps.ts';
import { partNotes } from './partNotes.ts';

const part = (id: string): Part => ({
  id,
  title: id,
  summary: '',
  covers: [id],
  risky: false,
  by: 'person',
});
const files = ['a/x.ts', 'b/x.go', 'c/x.ts', 'c/y.go'].map((path) => box(`file:${path}`));

function workspace(gaps?: Gap[]) {
  const partBoxes = ['a', 'b', 'c', REST_PART].map((id) =>
    box(id, null, { kind: 'part', fileCount: id === 'c' ? 2 : 1 }),
  );
  const map: MapDoc = {
    schema: 1,
    boxes: [...files, ...partBoxes],
    lines: [],
    ...(gaps && { gaps }),
  };
  const lines = [line('a', 'c'), line('a', 'b', { change: 'removed' })];
  return {
    map,
    index: indexMap(map),
    parts: ['a', 'b', 'c'].map(part),
    partsView: { boxes: partBoxes, lines },
  };
}
const unread = (path: string): Gap => ({ path, reason: 'language', detail: 'Go' });

it('says which parts nothing uses, also when the change took the last use away', () => {
  expect(partNotes(workspace())).toEqual({
    a: 'No other part uses this.',
    b: 'No other part uses this.',
  });
});

it('names what was not read on its own part, and says nothing about imports there', () => {
  const notes = partNotes(workspace([unread('b/x.go'), unread('c/y.go')]));
  expect(notes.a).toBe('No other part uses this, as far as the map knows.');
  expect(notes.b).toMatch(/not read/);
  expect(notes.b).not.toMatch(/uses this/);
  expect(notes.c).toMatch(/not read/);
});

it('knows an unread file from a folder that is read in part', () => {
  const known = workspace([
    unread('b/x.go'),
    { path: 'a/x.ts', reason: 'unresolved', detail: './gone' },
  ]);
  const [a, b] = files;
  if (!a || !b) throw new Error('no files');
  expect(isUnread(known, a)).toBe(false);
  expect(isUnread(known, b)).toBe(true);
  expect(Object.keys(gapNotes(known, files))).toEqual([b.id]);
});
