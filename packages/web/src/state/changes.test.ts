import {
  type Box,
  changedFilesUnder,
  type FileChange,
  fileId,
  groupId,
  indexMap,
  lineId,
  type MapDiff,
  ROOT_ID,
} from '@p32/core';
import { expect, it, vi } from 'vitest';
import { filesByBox, inReadingOrder } from './changes.ts';

const box = (id: string, parentId: string | null): Box => ({
  id,
  parentId,
  floor: 'code',
  kind: id.startsWith('file') ? 'file' : 'group',
  title: id,
  summary: '',
  path: id.slice(id.indexOf(':') + 1),
  fileCount: 1,
  lineCount: 1,
});
const change = (path: string, oldPath?: string): FileChange => ({
  path,
  ...(oldPath ? { oldPath } : {}),
  status: oldPath ? 'renamed' : 'modified',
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
const index = indexMap(map);

it('gives the same files as core for every box', () => {
  const files = [
    change('a/in/x.ts'),
    change('a/logo.png'),
    change('b/y.ts', 'a/in/y.ts'),
    change('b/z.png', 'b/old.png'),
    change('lock.yaml'),
  ];
  const diff = { files, map } as unknown as MapDiff;
  const found = filesByBox(files, index);
  for (const { id } of map.boxes)
    expect(found.get(id) ?? [], id).toEqual(changedFilesUnder(diff, index, id));
});

it('looks up each file once, not once for each box', () => {
  const files = Array.from({ length: 50 }, (_, i) => change(`a/in/${i}.png`));
  const lookups = vi.spyOn(index.byId, 'get');
  filesByBox(files, index);
  // The folder names of a path plus the boxes above it.
  expect(lookups.mock.calls.length).toBeLessThan(files.length * 12);
});

it('puts what others build on first, and leaves removed lines out of it', () => {
  const importLine = (from: string, to: string) => ({
    id: lineId(fileId(from), fileId(to), 'import'),
    from: fileId(from),
    to: fileId(to),
    kind: 'import' as const,
    weight: 1,
  });
  const now = importLine('a/in/x.ts', 'b/y.ts');
  const removed = importLine('b/y.ts', 'a/in/x.ts');
  const diff = {
    files: [change('README.md'), change('a/in/x.ts'), change('b/y.ts')],
    map: { ...map, lines: [now, removed] },
    boxes: {},
    lines: { [removed.id]: 'removed' },
  } as unknown as MapDiff;
  const paths = inReadingOrder(diff).files.map((file) => file.path);
  expect(paths).toEqual(['b/y.ts', 'a/in/x.ts', 'README.md']);
});
