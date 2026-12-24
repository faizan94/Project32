import { type Box, fileId, groupId, indexMap, ROOT_ID } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { holderIn, insideOf, wholeFolder } from './folders.ts';

const box = (id: string, parentId: string | null): Box => ({
  id,
  parentId,
  lineCount: 1,
  floor: id.startsWith('file') ? 'code' : 'architecture',
  kind: id.startsWith('file') ? 'file' : 'group',
  title: id,
  summary: '',
  path: id.slice(id.indexOf(':') + 1),
  fileCount: 1,
});

const index = indexMap({
  schema: 1,
  lines: [],
  boxes: [
    box(ROOT_ID, null),
    box(groupId('~files'), ROOT_ID),
    box(fileId('x.ts'), groupId('~files')),
    box(groupId('a'), ROOT_ID),
    box(fileId('a/1.ts'), groupId('a')),
    box(groupId('a/~other'), groupId('a')),
    box(fileId('a/2.ts'), groupId('a/~other')),
  ],
});

describe('folders', () => {
  it('looks through made-up groups', () => {
    const { folders, files } = insideOf(index, ROOT_ID);
    expect(folders.map(({ id }) => id)).toEqual([groupId('a')]);
    expect(files.map(({ id }) => id)).toEqual([fileId('x.ts')]);
  });
  it('shows a folder as a whole, but opens loose files on their own', () => {
    expect(wholeFolder(index, groupId('a/~other'))).toBe(groupId('a'));
    expect(wholeFolder(index, groupId('~files'))).toBe(groupId('~files'));
  });
  it('finds the box that holds a file', () => {
    expect(holderIn(index, ROOT_ID, fileId('a/2.ts'))).toBe(groupId('a'));
    expect(holderIn(index, groupId('a'), fileId('x.ts'))).toBeNull();
  });
});
