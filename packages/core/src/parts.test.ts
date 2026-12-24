import { describe, expect, it } from 'vitest';
import type { FileChange, MapDiff } from './change.ts';
import { diffMaps } from './diff.ts';
import { gapWords, importersOf, unreadWords } from './facts.ts';
import { ROOT_ID, fileId, lineId, type Gap, type MapDoc } from './map.ts';
import { OverlaySchema, emptyOverlay } from './overlay.ts';
import {
  REST_PART,
  foldersAsParts,
  mergeParts,
  partChanges,
  partOf,
  partsView,
  type Part,
} from './parts.ts';
import { applyOverlay } from './view.ts';

const part = (id: string, covers: string[], extra: Partial<Part> = {}): Part => ({
  id: `part:${id}`,
  title: id,
  summary: '',
  covers,
  risky: false,
  by: 'ai',
  ...extra,
});

function mapOf(paths: string[], imports: [string, string][] = []): MapDoc {
  return {
    schema: 1,
    boxes: paths.map((path) => ({
      id: fileId(path),
      floor: 'code' as const,
      kind: 'file' as const,
      parentId: ROOT_ID,
      title: path,
      summary: '',
      path,
      fileCount: 1,
      lineCount: 10,
      ...(path.endsWith('.ts') && { symbols: [] }),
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
const change = (
  path: string,
  status: FileChange['status'] = 'modified',
  oldPath?: string,
): FileChange => ({
  path,
  status,
  additions: 2,
  deletions: 1,
  binary: false,
  ...(oldPath !== undefined && { oldPath }),
});
const diffOf = (base: MapDoc, head: MapDoc, files: FileChange[]): MapDiff =>
  diffMaps(base, head, files, { ref: 'a', sha: 'a' }, { ref: 'b', sha: 'b' });

describe('partOf', () => {
  it('takes the longest match, and whole folder names only', () => {
    const parts = [part('app', ['src']), part('billing', ['src/billing', 'package.json'])];
    const at = (path: string) => partOf(parts, path)?.title;
    expect(at('src/a.ts')).toBe('app');
    expect(at('src/billing/a.ts')).toBe('billing');
    expect(at('src/billing2/a.ts')).toBe('app');
    expect(at('package.json')).toBe('billing');
    expect(at('__proto__')).toBeUndefined();
    expect(partOf([part('all', [''])], 'x/y.ts')?.title).toBe('all');
  });
});

describe('partsView', () => {
  const map = mapOf(
    ['a/1.ts', 'a/2.ts', 'b/1.ts', '__proto__'],
    [
      ['a/1.ts', 'b/1.ts'],
      ['a/2.ts', 'b/1.ts'],
      ['a/1.ts', 'a/2.ts'],
      ['__proto__', 'a/1.ts'],
    ],
  );
  const parts = [part('b', ['b']), part('a', ['a'])];

  it('draws parts and rolls up the code lines, with no file off the map', () => {
    const { boxes, lines } = partsView(map, parts);
    expect(boxes.map((box) => [box.id, box.kind, box.fileCount, box.lineCount])).toEqual([
      ['part:b', 'part', 1, 10],
      ['part:a', 'part', 2, 20],
      [REST_PART, 'part', 1, 10],
    ]);
    expect(lines.map((line) => [line.from, line.to, line.weight])).toEqual([
      ['part:a', 'part:b', 2],
      [REST_PART, 'part:a', 1],
    ]);
    expect(partsView(map, parts)).toEqual({ boxes, lines });
  });

  it('has a box for a changed file that is not on the map itself', () => {
    const covered = mapOf(['a/1.ts']);
    expect(partsView(covered, parts).boxes).toHaveLength(2);
    const files = [change('logo.png')];
    const diff = diffOf(covered, covered, files);
    expect(partsView(diff.map, parts, diff).boxes.at(-1)?.id).toBe(REST_PART);
    expect(Object.keys(partChanges(diff, parts))).toEqual([REST_PART]);
  });

  it('marks lines that are new', () => {
    const before = mapOf(['a/1.ts', 'b/1.ts']);
    const after = mapOf(['a/1.ts', 'b/1.ts'], [['a/1.ts', 'b/1.ts']]);
    const diff = diffOf(before, after, [change('a/1.ts')]);
    expect(partsView(diff.map, parts, diff).lines[0]?.change).toBe('added');
  });
});

describe('partChanges', () => {
  it('says what happened to each part, at both ends of a move', () => {
    const base = mapOf(['a/1.ts', 'b/1.ts', 'c/1.ts', 'e/1.ts']);
    const head = mapOf(['a/1.ts', 'a/moved.ts', 'd/1.ts', 'e/1.ts']);
    const files = [
      change('a/moved.ts', 'renamed', 'b/1.ts'),
      change('c/1.ts', 'removed'),
      change('d/1.ts', 'added'),
    ];
    const parts = ['a', 'b', 'c', 'd', 'e'].map((name) => part(name, [name]));
    const changes = partChanges(diffOf(base, head, files), parts);
    expect(Object.entries(changes).map(([id, { status, files: n }]) => [id, status, n])).toEqual([
      ['part:a', 'changed', 1],
      ['part:b', 'removed', 1],
      ['part:c', 'removed', 1],
      ['part:d', 'added', 1],
    ]);
    expect(changes['part:d']).toMatchObject({ additions: 2, deletions: 1 });
  });

  it('does not call a part new when it had files before', () => {
    const base = mapOf(['a/1.ts']);
    const head = mapOf(['a/2.ts']);
    const files = [change('a/1.ts', 'removed'), change('a/2.ts', 'added')];
    expect(partChanges(diffOf(base, head, files), [part('a', ['a'])])['part:a']?.status).toBe(
      'changed',
    );
  });
});

describe('foldersAsParts', () => {
  const covered = (...paths: string[]) => {
    const parts = foldersAsParts(mapOf(paths));
    expect(foldersAsParts(mapOf(paths.toReversed()))).toEqual(parts);
    return parts.map((item) => item.covers[0]);
  };

  it('opens a folder that holds all the code, however deep', () => {
    expect(covered('src/api/1.ts', 'src/db/1.ts', 'README.md')).toEqual(['src/api', 'src/db']);
    expect(covered('app/src/web/1.ts', 'app/src/db/1.ts')).toEqual(['app/src/db', 'app/src/web']);
    expect(covered('src/api/1.ts', 'src/db/1.ts', 'src/main.ts')).toEqual(['src/api', 'src/db']);
    expect(covered('docs/a/1.md', 'src/api/1.ts', 'src/db/1.ts')).toEqual([
      'docs',
      'src/api',
      'src/db',
    ]);
    expect(foldersAsParts(mapOf(['src/api/1.ts', 'src/db/1.ts']))[0]).toMatchObject({
      id: 'part:src/api',
      title: 'api',
    });
  });

  it('stays at a folder with no folders, or with most files beside them', () => {
    expect(covered('src/1.ts', 'src/2.ts')).toEqual(['src']);
    expect(covered('lib/1.ts', 'lib/2.ts', 'lib/3.ts', 'lib/util/1.ts')).toEqual(['lib']);
    expect(covered('README.md')).toEqual([]);
  });

  it('makes one part per top folder, in the same order each time', () => {
    const map = mapOf(['web/x/1.ts', 'api/1.ts', 'web/2.ts', 'README.md']);
    expect(foldersAsParts(map).map(({ id, covers }) => [id, covers])).toEqual([
      ['part:api', ['api']],
      ['part:web', ['web']],
    ]);
  });
});

describe('mergeParts', () => {
  const map = mapOf(['a/1.ts', 'a/2.ts', 'a/3.ts', 'b/1.ts', 'c/1.ts']);

  it('keeps the parts of the person, with all they cover, through three drafts', () => {
    const mine = part('billing', ['a'], { by: 'person', title: 'Money' });
    let parts = [mine, part('old', ['b'])];
    for (let i = 0; i < 3; i += 1)
      parts = mergeParts(map, parts, [
        part('x', ['a/1.ts', 'b'], { title: 'Shop' }),
        part('y', ['a'], { title: 'Payments' }),
      ]);
    expect(parts).toEqual([mine, part('old', ['b'], { title: 'Shop' })]);
  });

  it('gives the id of the old part with the most files in common, once', () => {
    const old = [part('one', ['a']), part('two', ['b', 'c'])];
    const drafted = [part('x', ['a/1.ts', 'b', 'c']), part('y', ['a/2.ts', 'a/3.ts'])];
    expect(mergeParts(map, old, drafted).map(({ id }) => id)).toEqual(['part:two', 'part:one']);
  });

  it('never gives an old id to a part that has nothing to do with it', () => {
    const old = [part('shop', ['a'])];
    const drafted = [
      part('x', ['b'], { title: 'Shop' }),
      part('y', ['c'], { title: 'Über uns!' }),
      part('z', ['c/1.ts'], { title: '!' }),
    ];
    expect(mergeParts(map, old, drafted).map(({ id }) => id)).toEqual([
      'part:shop-2',
      'part:über-uns',
      'part:part',
    ]);
  });
});

describe('gaps', () => {
  const gaps: Gap[] = [
    { path: 'a.go', reason: 'language', detail: 'Go' },
    { path: 'b.go', reason: 'language', detail: 'Go' },
    { path: 'c.vue', reason: 'language', detail: 'Vue' },
    { path: 'd.ts', reason: 'parse', detail: 'x' },
    { path: 'd.ts', reason: 'parse', detail: 'y' },
    { path: 'e.ts', reason: 'unresolved', detail: './x' },
    { path: 'e.ts', reason: 'unresolved', detail: './y' },
  ];

  it('says in words what was not read', () => {
    expect(gapWords({ ...mapOf([]), gaps })).toBe(
      '2 Go files and 1 Vue file were not read: a.go, b.go, c.vue. 1 file could not be parsed: d.ts. 2 imports could not be followed, in e.ts.',
    );
    expect(gapWords({ ...mapOf([]), gaps: gaps.slice(2, 3) })).toBe(
      '1 Vue file was not read: c.vue.',
    );
    const many = ['a', 'b', 'c', 'd', 'e'].map((path) => ({ path, reason: 'parse' as const }));
    expect(gapWords({ ...mapOf([]), gaps: many })).toBe(
      '5 files could not be parsed: a, b, c and 2 more.',
    );
    expect(gapWords(mapOf([]))).toBe('');
  });

  it('say of one file why nothing is known about it', () => {
    const map = { ...mapOf(['d.ts', 'e.ts']), gaps };
    expect(unreadWords(map, 'a.go')).toBe('This file was not read: Go.');
    expect(unreadWords(map, 'd.ts')).toBe('This file could not be parsed.');
    expect(unreadWords(map, 'e.ts')).toBe('');
  });

  it('stay on the map under an overlay and in a diff, where the head counts', () => {
    const base = { ...mapOf(['a.ts']), gaps: gaps.slice(0, 1) };
    const head = { ...mapOf(['a.ts']), gaps };
    expect(diffOf(base, head, []).map.gaps).toEqual(gaps);
    expect(diffOf(base, mapOf([]), []).map).not.toHaveProperty('gaps');
    expect(applyOverlay(head, emptyOverlay()).gaps).toEqual(gaps);
  });
});

describe('importersOf', () => {
  const map = mapOf(
    ['a.ts', 'b.ts', '__proto__.ts', 'x.go'],
    [
      ['b.ts', '__proto__.ts'],
      ['a.ts', '__proto__.ts'],
    ],
  );

  it('lists the files that import one', () => {
    expect(importersOf(map, '__proto__.ts')).toEqual(['a.ts', 'b.ts']);
    expect(importersOf(map, 'a.ts')).toEqual([]);
  });

  it('does not say "none" for a file it cannot know about', () => {
    expect(importersOf(map, 'x.go')).toBeNull();
    expect(importersOf(map, 'gone.ts')).toBeNull();
  });
});

describe('an overlay from before parts', () => {
  it('still opens', () => {
    const { parts, ...old } = emptyOverlay();
    expect(OverlaySchema.parse(old)).toEqual({ ...old, parts });
  });

  it('turns goals into parts of the person, with their notes', () => {
    const tie = (to: string, kind = 'realizes') => ({
      id: `${kind}:goal:1->${to}`,
      from: 'goal:1',
      to,
      kind,
      weight: 1,
    });
    const note = (targetId: string, targetKind: string) => ({
      id: targetId,
      targetId,
      targetKind,
      kind: 'note',
      text: '',
      author: '',
      createdAt: '',
    });
    const box = { floor: 'business', kind: 'goal', parentId: null, path: '' };
    const links = [tie('group:src/billing'), tie('file:a.ts'), tie('group:src/~files')];
    const drawn = tie('group:src', 'link');
    const mine = part('mine', ['web'], { by: 'person' });
    const old = {
      ...emptyOverlay(),
      parts: [mine],
      goals: [
        { ...box, id: 'goal:1', title: 'Sell', summary: 'Why', fileCount: 0, lineCount: 0 },
        { ...box, id: 'goal:2', title: 'Later', summary: '', fileCount: 0, lineCount: 0 },
      ],
      links: [...links, drawn],
      notes: [note('goal:1', 'box'), note(links[0]!.id, 'line'), note('group:src', 'box')],
    };
    const read = OverlaySchema.parse(old);
    expect(read.parts).toEqual([
      mine,
      {
        id: 'goal:1',
        title: 'Sell',
        summary: 'Why',
        covers: ['src/billing', 'a.ts', 'src'],
        risky: false,
        by: 'person',
      },
      { id: 'goal:2', title: 'Later', summary: '', covers: [], risky: false, by: 'person' },
    ]);
    expect(read).not.toHaveProperty('goals');
    expect(read.links).toEqual([drawn]);
    expect(read.notes.map(({ targetId, targetKind }) => [targetId, targetKind])).toEqual([
      ['goal:1', 'box'],
      ['goal:1', 'box'],
      ['group:src', 'box'],
    ]);
    expect(OverlaySchema.parse(read)).toEqual(read);
    // A line of a goal that was taken away must not keep the overlay from opening.
    expect(OverlaySchema.parse({ ...emptyOverlay(), links }).links).toEqual([]);
    expect(OverlaySchema.safeParse({ ...old, notes: [{}] }).success).toBe(false);
  });
});
