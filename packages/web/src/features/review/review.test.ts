import {
  type Box,
  type DriftFinding,
  type FileChange,
  fileId,
  groupId,
  indexMap,
  ROOT_ID,
} from '@p32/core';
import { describe, expect, it } from 'vitest';
import { findingsFor, groupByTopBox, refName } from './review.ts';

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
const change = (path: string): FileChange => ({
  path,
  status: 'modified',
  additions: 1,
  deletions: 0,
  binary: false,
});

describe('groupByTopBox', () => {
  const index = indexMap({
    schema: 1,
    lines: [],
    boxes: [
      box(ROOT_ID, null),
      box(groupId('a'), ROOT_ID),
      box(groupId('a/in'), groupId('a')),
      box(fileId('a/in/x.ts'), groupId('a/in')),
    ],
  });
  it('keeps every file, also those without a box', () => {
    const groups = groupByTopBox(
      [change('a/in/x.ts'), change('a/logo.png'), change('lock.yaml')],
      index,
    );
    const summary = groups.map((group) => [
      group.box.id,
      group.files.map(({ change, ownerId }) => [change.path, ownerId]),
    ]);
    expect(summary).toEqual([
      [ROOT_ID, [['lock.yaml', ROOT_ID]]],
      [
        groupId('a'),
        [
          ['a/in/x.ts', fileId('a/in/x.ts')],
          ['a/logo.png', groupId('a')],
        ],
      ],
    ]);
  });
});

it('puts the worst finding first', () => {
  const finding = (path: string, fit: DriftFinding['fit']): DriftFinding => ({
    path,
    fit,
    why: '',
    question: '',
  });
  const all = [
    finding('a', 'fits'),
    finding('b', 'unclear'),
    finding('c', 'beyond'),
    finding('d', 'beyond'),
  ];
  expect(findingsFor(all, ['a', 'b', 'c']).map(({ path }) => path)).toEqual(['c', 'b', 'a']);
});

it('names refs for people', () => {
  expect(refName('WORKTREE')).toBe('Working files');
  expect(refName('refs/p32/pr-12')).toBe('PR #12');
  expect(refName('feature/x')).toBe('feature/x');
});
