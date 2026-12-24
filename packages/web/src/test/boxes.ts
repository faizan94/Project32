import { type Box, lineId, type ViewLine } from '@p32/core';

/** A box of a test map. The id says what it is: 'file:a/b.ts' is a file, anything else a folder. */
export function box(id: string, parentId: string | null = null, more: Partial<Box> = {}): Box {
  const isFile = id.startsWith('file:');
  const path = id.slice(id.indexOf(':') + 1);
  return {
    id,
    parentId,
    floor: isFile ? 'code' : 'architecture',
    kind: isFile ? 'file' : 'group',
    title: path.slice(path.lastIndexOf('/') + 1),
    summary: '',
    path,
    fileCount: 1,
    lineCount: 1,
    ...more,
  };
}

export const line = (from: string, to: string, more: Partial<ViewLine> = {}): ViewLine => {
  const { kind = 'import' } = more;
  return { id: lineId(from, to, kind), from, to, kind, weight: 1, ...more };
};
