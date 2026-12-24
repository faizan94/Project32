import { PRODUCT, type ReviewSummary } from '@p32/core';
import { describe, expect, it } from 'vitest';
import {
  decidedVersion,
  lastApproval,
  type RefContext,
  refName,
  reviewScope,
  sinceLabel,
} from './refNames.ts';

describe('names for people', () => {
  const git: RefContext = { project: 'shop', plainFolder: false, commits: [] };
  const sha = 'a'.repeat(40);
  const folder: RefContext = {
    project: 'shop',
    plainFolder: true,
    commits: [{ sha, subject: 'Before pricing', author: '', date: '' }],
  };
  it('names refs', () => {
    expect(refName('WORKTREE', git)).toBe('Files on disk');
    expect(refName(`refs/${PRODUCT.id}/pr-12`, git)).toBe('PR #12');
    expect(refName('feature/x', git)).toBe('feature/x');
  });
  it('names what a review looks at', () => {
    expect(reviewScope('main', 'WORKTREE', git)).toBe('Files on disk compared with main');
    expect(reviewScope('EMPTY', 'WORKTREE', git)).toBe('Everything in shop');
    expect(reviewScope('EMPTY', 'main', git)).toBe('Everything in main');
  });
  it('never shows a hash in a plain folder', () => {
    expect(reviewScope(sha, 'WORKTREE', folder)).toContain('Changes since Before pricing');
    expect(reviewScope('b'.repeat(40), 'WORKTREE', folder)).toBe(
      'Changes since an earlier snapshot',
    );
  });
});

describe('where a review of a folder starts', () => {
  const snapshot = (sha: string, subject: string) => ({ sha, subject, author: '', date: '' });
  const review = (title: string, state: 'open' | 'approved') => ({ title, state }) as ReviewSummary;
  const list = [
    snapshot('4', 'Middle of the work'),
    snapshot('3', 'Approved: Taken back'),
    snapshot('2', 'Approved: Prices'),
    snapshot('1', 'Before pricing'),
  ];
  const reviews = [review('Prices', 'approved'), review('Taken back', 'open')];
  it('finds the last approval that still holds, not a later snapshot', () => {
    expect(lastApproval(list, reviews)).toBe('2');
    expect(lastApproval(list, [])).toBeUndefined();
  });
  it('says plainly what each choice is', () => {
    expect(list.map((item) => sinceLabel(item, '2').replace(/ \(.*/, ''))).toEqual([
      'Since snapshot: Middle of the work',
      'Since an earlier approval',
      'Since the last approval',
      'Since snapshot: Before pricing',
    ]);
  });
  it('never puts one title inside another', () => {
    const context: RefContext = { project: 'shop', plainFolder: true, commits: list };
    expect(reviewScope('2', 'WORKTREE', context)).toMatch(/^Changes since the approval of/);
  });
});

it('names the version a decision was made on', () => {
  const sha = '0123456789abcdef0123456789abcdef01234567';
  expect(decidedVersion(sha)).toMatch(/^commit 0123456/);
  expect(decidedVersion('no commit yet plus uncommitted files')).toBe(
    'files on disk, no commit yet',
  );
});
