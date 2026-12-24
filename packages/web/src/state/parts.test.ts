import {
  type Box,
  type BoxChange,
  emptyOverlay,
  fileId,
  groupId,
  type MapDiff,
  type MapDoc,
  ROOT_ID,
} from '@p32/core';
import { expect, it } from 'vitest';
import { changedByBox, shownParts, withPartChanges, withParts } from './parts.ts';

const box = (id: string, parentId: string | null): Box => ({
  id,
  floor: 'code',
  kind: id.startsWith('file') ? 'file' : 'group',
  parentId,
  title: id,
  summary: '',
  path: id.slice(id.indexOf(':') + 1),
  fileCount: 1,
  lineCount: 1,
});
const map: MapDoc = {
  schema: 1,
  boxes: [
    box(ROOT_ID, null),
    ...['a', 'b'].map((name) => box(groupId(name), ROOT_ID)),
    box(fileId('a/x.ts'), groupId('a')),
    box(fileId('b/y.ts'), groupId('b')),
  ],
  lines: [],
};
const change: BoxChange = { status: 'changed', files: 1, additions: 2, deletions: 1 };
const side = { ref: 'x', sha: 'x' };
const diff = {
  base: side,
  head: side,
  map,
  boxes: { [fileId('a/x.ts')]: change },
  lines: {},
  files: [{ path: 'a/x.ts', status: 'changed', additions: 2, deletions: 1 }],
} as unknown as MapDiff;

it('puts a box for each part on the map, and says what the change did to it', () => {
  const parts = shownParts(map, emptyOverlay());
  const { index } = withParts(map, parts, diff);
  expect(index.byId.get('part:a')).toMatchObject({ kind: 'part', fileCount: 1 });
  const { boxes } = withPartChanges(diff, parts);
  expect(boxes['part:a']).toEqual(change);
  expect(boxes['part:b']).toBeUndefined();
  expect(boxes[fileId('a/x.ts')]).toBe(change);
  const changed = changedByBox(diff, index, parts);
  expect(changed.get('part:a')).toEqual(diff.files);
  expect(changed.get(groupId('a'))).toEqual(diff.files);
});
