import { type Box, fileId, groupId, indexMap, ROOT_ID } from '@p32/core';
import type * as Navigate from './navigate.ts';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const box = (id: string, parentId: string | null, lineCount: number): Box => ({
  id,
  parentId,
  lineCount,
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
    box(ROOT_ID, null, 30),
    box(groupId('a'), ROOT_ID, 10),
    box(groupId('b'), ROOT_ID, 20),
    box(fileId('a/x.ts'), groupId('a'), 10),
    box(fileId('b/y.ts'), groupId('b'), 20),
  ],
});

describe('moving between floors', () => {
  let nav: typeof Navigate;
  // The place store reads the browser URL when it loads.
  beforeAll(async () => {
    vi.stubGlobal('window', { location: { search: '' }, addEventListener: () => undefined });
    nav = await import('./navigate.ts');
  });

  it('shows the floor that holds the open group', () => {
    const at = (floor: 'architecture' | 'code', viewId: string) =>
      nav.repairPlace(index, { floor, viewId, selection: null, tool: null, reviewId: null });
    expect(at('architecture', groupId('a'))).toEqual({ floor: 'code', viewId: groupId('a') });
    expect(at('code', ROOT_ID)).toEqual({ floor: 'architecture', viewId: ROOT_ID });
    expect(at('code', 'group:gone')).toEqual({ floor: 'architecture', viewId: ROOT_ID });
    expect(at('code', groupId('a'))).toBeNull();
  });
  it('goes down to the biggest group with files', () => {
    expect(nav.codeView(index, ROOT_ID)).toBe(groupId('b'));
    expect(nav.codeView(index, fileId('a/x.ts'))).toBe(groupId('a'));
  });
  it('goes up until groups show', () => {
    expect(nav.architectureView(index, groupId('a'))).toBe(ROOT_ID);
  });
  it('names the floor of a group by what is inside', () => {
    expect(nav.floorInside(index, ROOT_ID)).toBe('architecture');
    expect(nav.floorInside(index, groupId('a'))).toBe('code');
  });
});
