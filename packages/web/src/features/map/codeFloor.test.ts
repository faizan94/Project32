import { type Box, fileId, groupId, indexMap, lineId, type MapDoc, ROOT_ID } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { codeFloor, limitPerFolder } from './codeFloor.ts';

const box = (id: string, parentId: string | null): Box => ({
  id,
  parentId,
  lineCount: 1,
  floor: id.startsWith('file') ? 'code' : 'architecture',
  kind: id.startsWith('file') ? 'file' : 'group',
  title: id.slice(id.lastIndexOf('/') + 1),
  summary: '',
  path: id.slice(id.indexOf(':') + 1),
  fileCount: 1,
});
const line = (from: string, to: string) => ({
  id: lineId(fileId(from), fileId(to)),
  from: fileId(from),
  to: fileId(to),
  kind: 'import' as const,
  weight: 1,
});
const many = Array.from({ length: 60 }, (_, i) => `big/sub/${String(i).padStart(2, '0')}.ts`);
const map: MapDoc = {
  schema: 1,
  boxes: [
    box(ROOT_ID, null),
    box(fileId('readme.md'), ROOT_ID),
    box(groupId('small'), ROOT_ID),
    box(fileId('small/a.ts'), groupId('small')),
    box(fileId('small/b.ts'), groupId('small')),
    box(groupId('big'), ROOT_ID),
    box(groupId('big/sub'), groupId('big')),
    ...many.map((path) => box(fileId(path), groupId('big/sub'))),
  ],
  lines: [line('small/a.ts', 'small/b.ts'), line('small/a.ts', 'big/sub/59.ts')],
};
const index = indexMap(map);

describe('code floor', () => {
  it('draws a small folder as a graph', () => {
    const view = codeFloor(map, index, groupId('small'));
    expect(view.frames).toBeUndefined();
    expect(view.boxes.map(({ path }) => path)).toEqual(['small/a.ts', 'small/b.ts']);
    expect(view.lines).toHaveLength(1);
  });
  it('shows files only, in one frame per folder', () => {
    const view = codeFloor(map, index, ROOT_ID);
    expect(view.boxes.every(({ kind }) => kind === 'file')).toBe(true);
    expect(view.frames?.sections.map(({ id, shown, total }) => [id, shown, total])).toEqual([
      [ROOT_ID, 1, 1],
      [groupId('small'), 2, 2],
      [groupId('big'), 33, 60],
    ]);
    expect(view.frames?.files[fileId('big/sub/59.ts')]).toEqual({
      sectionId: groupId('big'),
      folder: 'sub',
    });
  });
  it('never hides a changed file while there is room, and counts those that are hidden', () => {
    const some = new Set(many.slice(50).map(fileId));
    const shown = new Set(codeFloor(map, index, ROOT_ID, some).boxes.map(({ id }) => id));
    expect([...some].every((id) => shown.has(id))).toBe(true);
    const all = codeFloor(map, index, ROOT_ID, new Set(many.map(fileId)));
    expect(all.frames?.sections.at(-1)?.hiddenChanges).toBe(27);
  });
  it('is empty for a folder without files', () => {
    const empty = { ...map, boxes: [box(ROOT_ID, null)] };
    expect(codeFloor(empty, indexMap(empty), ROOT_ID).boxes).toEqual([]);
  });
  it('shares the room between folders', () => {
    expect(limitPerFolder([10, 10], 0)).toBe(10);
    expect(limitPerFolder([100, 100], 0)).toBe(18);
    expect(limitPerFolder(Array<number>(30).fill(9), 0)).toBe(4);
  });
});
