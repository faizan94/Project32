import { describe, expect, it } from 'vitest';
import type { FileChange } from './change.ts';
import { fileId, lineId, type MapDoc } from './map.ts';
import { readingOrder } from './order.ts';

const change = (path: string, status: FileChange['status'] = 'modified'): FileChange => ({
  path,
  status,
  additions: 1,
  deletions: 0,
  binary: false,
});

function mapOf(paths: string[], imports: [string, string][]): MapDoc {
  return {
    schema: 1,
    boxes: paths.map((path) => ({
      id: fileId(path),
      floor: 'code' as const,
      kind: 'file' as const,
      parentId: 'group:',
      title: path,
      summary: '',
      path,
      fileCount: 1,
      lineCount: 1,
    })),
    lines: imports.map(([from, to]) => ({
      id: lineId(fileId(from), fileId(to)),
      from: fileId(from),
      to: fileId(to),
      kind: 'import' as const,
      weight: 1,
    })),
  };
}

describe('readingOrder', () => {
  const paths = ['README.md', 'src/api.ts', 'src/api.test.ts', 'src/types.ts', 'src/ui.tsx'];
  const map = mapOf(paths, [
    ['src/api.ts', 'src/types.ts'],
    ['src/ui.tsx', 'src/api.ts'],
    ['src/api.test.ts', 'src/api.ts'],
  ]);

  it('puts what others build on first, tests after their code, docs last', () => {
    expect(
      readingOrder(
        map,
        paths.map((path) => change(path)),
      ),
    ).toEqual(['src/types.ts', 'src/api.ts', 'src/api.test.ts', 'src/ui.tsx', 'README.md']);
  });

  it('gives the same order whatever order the files come in', () => {
    const files = paths.map((path) => change(path));
    expect(readingOrder(map, [...files].reverse())).toEqual(readingOrder(map, files));
  });

  it('keeps every file once, also removed ones, loops and files it knows nothing about', () => {
    const loop = mapOf(
      ['a.ts', 'b.ts'],
      [
        ['a.ts', 'b.ts'],
        ['b.ts', 'a.ts'],
      ],
    );
    const files = [change('b.ts'), change('a.ts'), change('gone.ts', 'removed'), change('x.bin')];
    expect(readingOrder(loop, files)).toEqual(['b.ts', 'a.ts', 'gone.ts', 'x.bin']);
    expect(readingOrder(loop, [change('only.test.ts')])).toEqual(['only.test.ts']);
    expect(readingOrder(loop, [])).toEqual([]);
  });

  it('ignores imports of files that did not change', () => {
    const files = [change('src/ui.tsx'), change('src/types.ts')];
    expect(readingOrder(map, files)).toEqual(['src/types.ts', 'src/ui.tsx']);
  });
});
