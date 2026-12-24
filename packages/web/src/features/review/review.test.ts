import {
  type DriftFinding,
  PRODUCT,
  type Review,
  type ReviewState,
  type ReviewSummary,
} from '@p32/core';
import { describe, expect, it } from 'vitest';
import type { Drawn } from '../../state/drawn.ts';
import {
  findingsFor,
  lastApproval,
  shortNames,
  sinceLabel,
  withRiskLabel,
  withUnseenParts,
  decidedVersion,
  drawnVersions,
  nextPath,
  refName,
  reviewScope,
  type RefContext,
  whyNot,
  whyNoVerdict,
} from './review.ts';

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
  expect(findingsFor(all, ['a', 'd', 'b', 'c']).map(({ path }) => path)).toEqual([
    'd',
    'c',
    'b',
    'a',
  ]);
});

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

it('goes to the next file that is not settled', () => {
  const paths = ['a', 'b', 'c'];
  expect(nextPath(paths, undefined, ['b'])).toBe('b');
  expect(nextPath(paths, 'b', ['a', 'b'])).toBe('a');
  expect(nextPath(paths, 'a', [])).toBe('b');
  expect(nextPath(paths, 'a', ['a'])).toBe('a');
});

describe('a verdict', () => {
  const state = {
    review: { id: 'r' } as Review,
    fingerprints: { 'a.ts': 'v2', 'b.ts': 'v1' },
  } as unknown as ReviewState;

  const drawn = (fingerprint: string, seen = 2, locked = false): Drawn => ({
    fingerprint,
    total: 2,
    seen: new Set(Array.from({ length: seen }, (_, i) => i)),
    locked,
    inexact: false,
    checked: false,
  });

  it('needs the code that is there now to be on screen', () => {
    expect(whyNoVerdict(['a.ts'], state, {})).toContain('not on screen');
    expect(whyNoVerdict(['a.ts'], state, { 'r|a.ts': drawn('v1') })).toContain(
      'not the code as it is now',
    );
    expect(whyNoVerdict(['a.ts'], state, { 'other|a.ts': drawn('v2') })).not.toBe('');
    expect(whyNoVerdict(['a.ts'], state, { 'r|a.ts': drawn('v2') })).toBe('');
  });
  it('needs every changed part to have been in view', () => {
    const half = { 'r|a.ts': drawn('v2', 1) };
    expect(whyNoVerdict(['a.ts'], state, half)).toBe('1 of 2 changed parts seen.');
    expect(withUnseenParts(['a.ts', 'b.ts'], state, half)).toBe('a.ts');
  });
  it('says that a locked file cannot be read, without a part to go to', () => {
    const locked = { 'r|a.ts': drawn('v2', 0, true) };
    expect(whyNoVerdict(['a.ts'], state, locked)).toContain('cannot be shown');
    expect(withUnseenParts(['a.ts'], state, locked)).toBeUndefined();
  });
  it('needs an extra tick when the text may hide changes', () => {
    const inexact = { ...drawn('v2'), inexact: true };
    expect(whyNoVerdict(['a.ts'], state, { 'r|a.ts': inexact })).toContain('another way');
    // There is no part to scroll to.
    expect(withUnseenParts(['a.ts'], state, { 'r|a.ts': inexact })).toBeUndefined();
    expect(whyNoVerdict(['a.ts'], state, { 'r|a.ts': { ...inexact, checked: true } })).toBe('');
  });
  it('needs every file of a group', () => {
    const one = { 'r|a.ts': drawn('v2') };
    expect(whyNoVerdict(['a.ts', 'b.ts'], state, one)).toContain('1 of 2');
  });
  it('is refused for a file without a known version', () => {
    expect(whyNoVerdict(['new.ts'], state, { 'r|new.ts': drawn('v1') })).not.toBe('');
  });
  it('carries the version that was drawn, not the newest one', () => {
    expect(drawnVersions(['a.ts'], 'r', { 'r|a.ts': drawn('v1') })).toEqual({ 'a.ts': 'v1' });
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

it('adds folders only to names that more files have', () => {
  const names = shortNames([
    'a/x/index.ts',
    'b/x/index.ts',
    'b/y/index.ts',
    'b/one.ts',
    'index.ts',
  ]);
  expect(Object.fromEntries(names)).toEqual({
    'a/x/index.ts': 'a/x/index.ts',
    'b/x/index.ts': 'b/x/index.ts',
    'b/y/index.ts': 'y/index.ts',
    'b/one.ts': 'one.ts',
    'index.ts': 'index.ts',
  });
});

it('names the advice of the guide apart from the reading order', () => {
  expect(withRiskLabel('It adds tax.\n\n**Start with:**\n- a.ts')).toContain(
    '**Where the risk is:**',
  );
});

it('names the version a decision was made on', () => {
  const sha = '0123456789abcdef0123456789abcdef01234567';
  expect(decidedVersion(sha)).toMatch(/^commit 0123456/);
  expect(decidedVersion('no commit yet plus uncommitted files')).toBe(
    'files on disk, no commit yet',
  );
});

describe('why a review cannot be approved', () => {
  const why = (progress: object, more: object = {}) =>
    whyNot({
      progress: { total: 2, open: [], concern: 0, ...progress },
      review: { base: { ref: 'main' } },
      ...more,
    } as unknown as ReviewState);
  it('names the reason', () => {
    expect(why({}, { baseMoved: { from: 'a', to: 'b' } })).toContain('main has moved');
    expect(why({ open: ['a'] })).toContain('the last open file');
    expect(why({ concern: 1 })).toBe('One file has a concern.');
  });
  it('never says that 0 files have a concern', () => expect(why({})).toContain('cannot be read'));
});
