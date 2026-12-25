import type { RefList } from '@p32/core';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../../api/client.ts';
import { keys, queryClient } from '../../api/queries.ts';
import {
  defaultRange,
  filterChoices,
  nothingOnDisk,
  refChoices,
  sameSides,
  updateBranches,
  useBranchUpdate,
} from './branches.ts';

const branch = (name: string, sha: string, more = {}) => ({
  name,
  sha,
  current: false,
  remote: name.startsWith('origin/'),
  ...more,
});
const refs: RefList = {
  branches: [
    branch('main', 'a'),
    branch('work', 'b', { current: true }),
    branch('same', 'a'),
    branch('origin/main', 'a'),
    branch('origin/feature/x', 'c'),
  ],
  commits: [{ sha: '1234567890', subject: 'First', author: '', date: '' }],
  defaultBase: 'main',
};
const on = (name: string, defaultBase: string): RefList => ({
  ...refs,
  defaultBase,
  branches: refs.branches.map((item) => ({ ...item, current: item.name === name })),
});

afterEach(() => void vi.restoreAllMocks());

it('says where each branch is, the current one first', () => {
  expect(refChoices(refs).map(({ label }) => label)).toEqual([
    'work (current branch)',
    'main',
    'same',
    'main (on origin)',
    'feature/x (only on origin)',
    '12345678 First',
  ]);
});

it('filters by any words of the name', () => {
  const found = (text: string) => filterChoices(refChoices(refs), text).map(({ value }) => value);
  expect(found('ORIGIN feat')).toEqual(['origin/feature/x']);
  expect(found('first')).toEqual(['1234567890']);
  expect(found('nothing')).toEqual([]);
});

it('starts with the current branch against the main one', () => {
  expect(defaultRange(refs, 'DISK')).toEqual({ base: 'main', head: 'work' });
  expect(defaultRange(on('main', 'main'), 'DISK').head).toBe('DISK');
  expect(defaultRange(on('main', 'origin/main'), 'DISK').head).toBe('DISK');
  expect(defaultRange(on('work', 'origin/main'), 'DISK').head).toBe('work');
  // No branch is checked out.
  expect(defaultRange(on('', 'main'), 'DISK').head).toBe('DISK');
});

it('never compares a feature branch with its own copy on the remote', () => {
  const own = {
    ...on('work', 'origin/work'),
    branches: [...on('work', '').branches, branch('origin/work', 'b')],
  };
  expect(defaultRange(own, 'DISK')).toEqual({ base: 'origin/main', head: 'work' });
});

it('says when the files on disk have no changes', () => {
  expect(nothingOnDisk('origin/main', on('main', 'main'), true)).toContain('nothing changed');
  expect(nothingOnDisk('origin/main', on('main', 'main'), false)).toBe('');
  expect(nothingOnDisk('main', refs, true)).toBe('');
});

it('does not compare a commit with itself', () => {
  expect(sameSides('main', 'main', refs)).toContain('Both sides are main');
  expect(sameSides('main', 'same', refs)).toContain('hold the same code');
  expect(sameSides('main', 'work', refs)).toBe('');
  expect(sameSides('main', 'WORKTREE', refs)).toBe('');
});

it('takes the new list also when one remote failed, and says so', async () => {
  const next = { ...refs, lastFetchedAt: 'now', fetchedAt: 'now' };
  vi.spyOn(api, 'fetchRefs').mockResolvedValue({ ...next, problem: 'backup did not answer.' });
  expect(await updateBranches()).toBe('Not every branch was updated. backup did not answer.');
  expect(queryClient.getQueryData<RefList>(keys.refs)?.lastFetchedAt).toBe('now');
  expect(useBranchUpdate.getState()).toEqual({
    running: false,
    problem: 'Not every branch was updated. backup did not answer.',
  });
});

it('keeps the old list when nothing could be reached', async () => {
  queryClient.setQueryData(keys.refs, refs);
  vi.spyOn(api, 'fetchRefs').mockRejectedValue(new Error('No network.'));
  expect(await updateBranches()).toBe('The branches were not updated. No network.');
  expect(queryClient.getQueryData(keys.refs)).toEqual(refs);
});
