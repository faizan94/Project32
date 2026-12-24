import { type FileChange, fileId, groupId, type MapDiff, ROOT_ID } from '@p32/core';
import { expect, it } from 'vitest';
import { inReadingOrder } from './changes.ts';
import { box, line } from '../test/boxes.ts';

const change = (path: string): FileChange => ({
  path,
  status: 'modified',
  additions: 1,
  deletions: 0,
  binary: false,
});
const map = {
  schema: 1 as const,
  lines: [],
  boxes: [
    box(ROOT_ID, null),
    box(groupId('a'), ROOT_ID),
    box(groupId('a/in'), groupId('a')),
    box(groupId('b'), ROOT_ID),
    box(fileId('a/in/x.ts'), groupId('a/in')),
    box(fileId('b/y.ts'), groupId('b')),
  ],
};

it('puts what others build on first, and leaves removed lines out of it', () => {
  const now = line(fileId('a/in/x.ts'), fileId('b/y.ts'));
  const removed = line(fileId('b/y.ts'), fileId('a/in/x.ts'));
  const diff = {
    files: [change('README.md'), change('a/in/x.ts'), change('b/y.ts')],
    map: { ...map, lines: [now, removed] },
    boxes: {},
    lines: { [removed.id]: 'removed' },
  } as unknown as MapDiff;
  const paths = inReadingOrder(diff).files.map((file) => file.path);
  expect(paths).toEqual(['b/y.ts', 'a/in/x.ts', 'README.md']);
});
