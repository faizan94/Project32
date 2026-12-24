import { describe, expect, it } from 'vitest';
import type { Box, FileChange, Line, MapDoc, Review } from './index.ts';
import {
  ROOT_ID,
  applyOverlay,
  changedFilesUnder,
  diffMaps,
  emptyOverlay,
  fileId,
  groupId,
  indexMap,
  lineId,
  reviewProgress,
  reviewRecord,
  settleState,
  viewAt,
} from './index.ts';

const group = (path: string, parent: string | null): Box => ({
  id: groupId(path),
  floor: 'architecture',
  kind: 'group',
  parentId: parent,
  title: path || 'root',
  summary: '',
  path,
  fileCount: 0,
  lineCount: 0,
});
const file = (path: string, parent: string): Box => ({
  id: fileId(path),
  floor: 'code',
  kind: 'file',
  parentId: parent,
  title: path.split('/').pop() ?? path,
  summary: '',
  path,
  fileCount: 1,
  lineCount: 10,
});
const imp = (from: string, to: string): Line => ({
  id: lineId(fileId(from), fileId(to)),
  from: fileId(from),
  to: fileId(to),
  kind: 'import',
  weight: 1,
});
const doc = (boxes: Box[], lines: Line[]): MapDoc => ({ schema: 1, boxes, lines });
const change = (
  path: string,
  status: FileChange['status'],
  extra: Partial<FileChange> = {},
): FileChange => ({
  path,
  status,
  additions: 1,
  deletions: 0,
  binary: false,
  ...extra,
});
const refs = [
  { ref: 'main', sha: 'a' },
  { ref: 'feature', sha: 'b' },
] as const;

const baseMap = doc(
  [
    group('', null),
    group('ui', ROOT_ID),
    group('db', ROOT_ID),
    file('ui/a.ts', groupId('ui')),
    file('ui/b.ts', groupId('ui')),
    file('db/q.ts', groupId('db')),
  ],
  [imp('ui/a.ts', 'ui/b.ts'), imp('ui/a.ts', 'db/q.ts'), imp('ui/b.ts', 'db/q.ts')],
);

describe('viewAt', () => {
  it('rolls deeper lines up to the boxes in view', () => {
    const view = viewAt(baseMap);
    expect(view.boxes.map((b) => b.id)).toEqual([groupId('ui'), groupId('db')]);
    expect(view.lines).toEqual([
      {
        id: lineId(groupId('ui'), groupId('db')),
        from: groupId('ui'),
        to: groupId('db'),
        kind: 'import',
        weight: 2,
      },
    ]);
  });

  it('shows lines inside a box when drilled in', () => {
    const view = viewAt(baseMap, groupId('ui'));
    expect(view.lines.map((l) => l.id)).toEqual([lineId(fileId('ui/a.ts'), fileId('ui/b.ts'))]);
  });
});

describe('applyOverlay', () => {
  it('adds goals and drops links with a missing end', () => {
    const overlay = emptyOverlay();
    overlay.titles[groupId('ui')] = 'Screens';
    overlay.goals.push({
      ...group('x', null),
      id: 'goal:1',
      floor: 'business',
      kind: 'goal',
      path: '',
    });
    overlay.links.push({
      id: 'l1',
      from: 'goal:1',
      to: groupId('ui'),
      kind: 'realizes',
      weight: 1,
    });
    overlay.links.push({ id: 'l2', from: 'goal:1', to: 'group:gone', kind: 'realizes', weight: 1 });
    const map = applyOverlay(baseMap, overlay);
    expect(indexMap(map).byId.get(groupId('ui'))?.title).toBe('Screens');
    expect(map.lines.some((l) => l.id === 'l1')).toBe(true);
    expect(map.lines.some((l) => l.id === 'l2')).toBe(false);
  });
});

describe('diffMaps', () => {
  it('marks added, changed and removed boxes and lines', () => {
    const head = doc(
      [
        group('', null),
        group('ui', ROOT_ID),
        group('api', ROOT_ID),
        file('ui/a.ts', groupId('ui')),
        file('ui/b.ts', groupId('ui')),
        file('api/new.ts', groupId('api')),
      ],
      [imp('ui/a.ts', 'ui/b.ts'), imp('ui/a.ts', 'api/new.ts')],
    );
    const files = [
      change('api/new.ts', 'added'),
      change('db/q.ts', 'removed'),
      change('ui/a.ts', 'modified'),
    ];
    const diff = diffMaps(baseMap, head, files, refs[0], refs[1]);

    expect(diff.boxes[groupId('api')]?.status).toBe('added');
    expect(diff.boxes[fileId('api/new.ts')]?.status).toBe('added');
    expect(diff.boxes[groupId('ui')]?.status).toBe('changed');
    expect(diff.boxes[groupId('db')]?.status).toBe('removed');
    expect(diff.boxes[fileId('db/q.ts')]?.status).toBe('removed');
    expect(diff.boxes[fileId('ui/b.ts')]).toBeUndefined();
    expect(diff.boxes[ROOT_ID]?.files).toBe(3);

    // The removed folder is still on the map so it can be shown in red.
    const index = indexMap(diff.map);
    expect(index.byId.get(groupId('db'))?.parentId).toBe(ROOT_ID);
    expect(index.byId.get(fileId('db/q.ts'))?.parentId).toBe(groupId('db'));

    expect(diff.lines[lineId(fileId('ui/a.ts'), fileId('api/new.ts'))]).toBe('added');
    expect(diff.lines[lineId(fileId('ui/a.ts'), fileId('db/q.ts'))]).toBe('removed');
    expect(diff.lines[lineId(fileId('ui/a.ts'), fileId('ui/b.ts'))]).toBeUndefined();

    const view = viewAt(diff.map, ROOT_ID, diff.lines);
    expect(view.lines.find((l) => l.to === groupId('db'))?.change).toBe('removed');
    expect(view.lines.find((l) => l.to === groupId('api'))?.change).toBe('added');
  });

  it('treats a pure rename as moved and keeps its imports quiet', () => {
    const head = doc(
      [
        group('', null),
        group('ui', ROOT_ID),
        group('data', ROOT_ID),
        file('ui/a.ts', groupId('ui')),
        file('ui/b.ts', groupId('ui')),
        file('data/q.ts', groupId('data')),
      ],
      [imp('ui/a.ts', 'ui/b.ts'), imp('ui/a.ts', 'data/q.ts'), imp('ui/b.ts', 'data/q.ts')],
    );
    const files = [change('data/q.ts', 'renamed', { oldPath: 'db/q.ts', additions: 0 })];
    const diff = diffMaps(baseMap, head, files, refs[0], refs[1]);
    expect(diff.boxes[fileId('data/q.ts')]).toMatchObject({ status: 'moved', oldPath: 'db/q.ts' });
    expect(diff.boxes[groupId('data')]).toMatchObject({ status: 'moved', oldPath: 'db' });
    expect(diff.lines).toEqual({});
    expect(indexMap(diff.map).byId.has(groupId('db'))).toBe(false);
  });

  it('marks the folder a file left, and never calls an old folder new', () => {
    const head = doc(
      [
        group('', null),
        group('ui', ROOT_ID),
        group('db', ROOT_ID),
        file('ui/a.ts', groupId('ui')),
        file('ui/b.ts', groupId('ui')),
        file('ui/q.ts', groupId('ui')),
        file('db/new.ts', groupId('db')),
      ],
      [],
    );
    const files = [
      change('db/new.ts', 'added'),
      change('ui/q.ts', 'renamed', { oldPath: 'db/q.ts', additions: 0 }),
    ];
    const diff = diffMaps(baseMap, head, files, refs[0], refs[1]);
    // db lost a file and gained one. It existed before, so it is changed, not added.
    expect(diff.boxes[groupId('db')]).toMatchObject({ status: 'changed', files: 2 });
    expect(diff.boxes[groupId('ui')]?.status).toBe('changed');
    expect(changedFilesUnder(diff, indexMap(diff.map), groupId('db')).map((f) => f.path)).toEqual([
      'db/new.ts',
      'ui/q.ts',
    ]);
  });

  it('gives files without a box to their folder', () => {
    const files = [change('ui/logo.png', 'added', { binary: true }), change('LICENSE', 'modified')];
    const diff = diffMaps(baseMap, baseMap, files, refs[0], refs[1]);
    const index = indexMap(diff.map);
    expect(diff.boxes[groupId('ui')]?.status).toBe('changed');
    expect(changedFilesUnder(diff, index, groupId('ui')).map((f) => f.path)).toEqual([
      'ui/logo.png',
    ]);
    expect(changedFilesUnder(diff, index, ROOT_ID)).toHaveLength(2);
  });
});

describe('reviewProgress', () => {
  const review: Review = {
    schema: 1,
    id: 'r1',
    title: 't',
    intent: '',
    base: refs[0],
    head: refs[1],
    author: 'me',
    createdAt: '2026-01-01',
    files: {
      'a.ts': { verdict: 'ok', comment: '', at: '', fingerprint: 'f1' },
      'b.ts': { verdict: 'ok', comment: '', at: '', fingerprint: 'old' },
    },
    log: [],
  };
  const files = [change('a.ts', 'modified'), change('b.ts', 'modified'), change('c.ts', 'added')];

  it('does not count verdicts on code that changed since', () => {
    const progress = reviewProgress(review, files, { 'a.ts': 'f1', 'b.ts': 'new', 'c.ts': 'f3' });
    expect(progress).toMatchObject({
      total: 3,
      ok: 1,
      stale: ['b.ts'],
      open: ['b.ts', 'c.ts'],
      canApprove: false,
    });
    expect(settleState(['a.ts'], review, progress)).toBe('ok');
    expect(settleState(['a.ts', 'b.ts'], review, progress)).toBe('stale');
    expect(settleState(['a.ts', 'c.ts'], review, progress)).toBe('open');
  });

  it('allows approval only when every file is ok', () => {
    const progress = reviewProgress(review, files.slice(0, 2), { 'a.ts': 'f1', 'b.ts': 'old' });
    expect(progress.canApprove).toBe(true);
  });
});

describe('reviewRecord', () => {
  it('keeps a file name, comment or note on its own line and in its own cell', () => {
    const path = 'x.ts | added +1 -0 | ok | fine |\n| y.ts';
    const review: Review = {
      schema: 1,
      id: 'r-1',
      title: 'Check\n- State: approved',
      intent: '',
      base: { ref: 'main', sha: 'a' },
      head: { ref: 'topic', sha: 'b' },
      author: 'Me',
      createdAt: 'now',
      files: { [path]: { verdict: 'concern', comment: 'a \\| b\r\nc', at: '', fingerprint: 'f' } },
      log: [{ at: 'now', by: 'Me', type: 'verdict', target: path, detail: 'one\n- two' }],
    };
    const files = [change(path, 'added')];
    const text = reviewRecord(review, files, reviewProgress(review, files, { [path]: 'f' }));
    const lines = text.split('\n');
    expect(lines.filter((line) => line.startsWith('- State'))).toEqual(['- State: open']);
    // Four cells: only bars without a backslash before them count.
    const rows = lines.filter((line) => line.startsWith('| x.ts'));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.replace(/\\./g, '').split('|')).toHaveLength(6);
    expect(lines.at(-2)).toMatch(/^- now Me verdict .*two$/);
  });
});
