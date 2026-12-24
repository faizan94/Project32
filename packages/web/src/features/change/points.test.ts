import type { FileChange, Part } from '@p32/core';
import { describe, expect, it } from 'vitest';
import {
  decided,
  evidence,
  example,
  failed,
  passed,
  point,
  standing,
  stateOf,
} from './fixtures.ts';
import { importWords } from './PointFiles.tsx';
import {
  codeToSee,
  isFromBefore,
  nextOpen,
  orderedPoints,
  pickPoint,
  sentBackNote,
  whyNoDecision,
  whyNote,
  whoMarked,
  withPoint,
  worstFirst,
} from './points.ts';

const ids = ['a', 'b', 'c', 'd'];

it('goes to the next undecided point, around the end', () => {
  expect(nextOpen(ids, 'b', ['a', 'd'])).toBe('d');
  expect(nextOpen(ids, 'd', ['a'])).toBe('a');
  expect(nextOpen(ids, 'a', [])).toBeNull();
});

it('opens the first undecided point, and stays on the one in the link', () => {
  expect(pickPoint(ids, null, ['c', 'd'])).toBe('c');
  expect(pickPoint(ids, 'a', ['c'])).toBe('a');
  expect(pickPoint(ids, 'gone', [])).toBe('a');
  expect(pickPoint([], null, [])).toBeNull();
});

it('puts a failed point first', () => {
  const state = stateOf([point('a'), point('b')], {
    review: { examples: [example('x', 'b')] },
    outcomes: { x: failed },
  });
  expect(orderedPoints(state).map(({ id }) => id)).toEqual(['b', 'a']);
});

describe('a decision', () => {
  const a = point('a');
  const state = stateOf([a]);
  it('needs the evidence on screen', () => {
    expect(whyNoDecision('accepted', undefined, state)).toContain('not on screen');
    expect(whyNoDecision('accepted', evidence(a), state)).toBe('');
  });
  it('is refused for every verdict when the evidence is an old one', () => {
    const moved = { ...state, evidence: { a: 'e2' } };
    for (const verdict of ['accepted', 'sent back', 'engineer'] as const)
      expect(whyNoDecision(verdict, evidence(a), moved)).toContain('Look at this point again');
  });
  it('needs the code of files no sentence speaks about, only to accept', () => {
    const shown = evidence(a, { needsCode: ['x.ts', 'y.ts'] });
    const now = { ...state, fingerprints: { 'x.ts': '2', 'y.ts': '1' } };
    const served = (files: object) => ({
      ...now,
      review: { ...now.review, served: { files: files as Record<string, string>, points: {} } },
    });
    expect(whyNoDecision('accepted', shown, now)).toContain('2 more files');
    // The code of x.ts changed after it was shown.
    expect(codeToSee(shown, served({ 'x.ts': '1', 'y.ts': '1' }))).toEqual(['x.ts']);
    expect(whyNoDecision('sent back', shown, now)).toBe('');
    expect(whyNoDecision('accepted', shown, served({ 'x.ts': '2', 'y.ts': '1' }))).toBe('');
  });
  it('is off in a closed change', () => {
    const closed = stateOf([a], { review: { approval: {} } });
    expect(whyNoDecision('accepted', evidence(a), closed)).toContain('closed');
  });
});

it('asks for a note when an example failed, or when the AI has two answers', () => {
  expect(whyNote({ examples: [{ example: example('x', 'a'), outcome: failed }] })).toContain(
    'failed',
  );
  const unsure = example('x', 'a', { expected: 300, blind: 0 });
  expect(whyNote({ examples: [{ example: unsure, outcome: passed }] })).toContain('two answers');
  expect(whyNote({ examples: [{ example: example('x', 'a'), outcome: passed }] })).toBe('');
});

it('starts the last note with what was sent back', () => {
  const decision = decided('sent back', 'Month two is billed.');
  expect(sentBackNote([point('a', { decision }), point('b')])).toBe(
    '- Point a\n  Month two is billed.',
  );
});

it('shows the failed example of a point first, and keeps the order of the others', () => {
  const examples = [
    { example: example('x', 'a'), outcome: passed },
    { example: example('y', 'a'), outcome: passed },
    { example: example('z', 'a'), outcome: failed },
  ];
  expect(worstFirst(evidence(point('a'), { examples })).map((item) => item.example.id)).toEqual([
    'z',
    'x',
    'y',
  ]);
});

it('shows the words and the decision of now on evidence that was read before them', () => {
  const edited = point('a', { text: 'My words', by: 'person', decision: decided('accepted') });
  expect(withPoint(evidence(point('a')), edited).point).toEqual(edited);
});

it('knows a point the AI wrote for an earlier version', () => {
  const a = point('a');
  const ran = (version: string) => ({
    examples: [example('x', 'a')],
    runs: [{ exampleId: 'x', version }],
  });
  expect(isFromBefore(a, stateOf([a], { review: ran('v0') }))).toBe(true);
  expect(isFromBefore(a, stateOf([a], { review: ran('v1') }))).toBe(false);
  const stale = { standing: standing({ stale: ['a'] }) };
  expect(isFromBefore(a, stateOf([a], stale))).toBe(true);
  // Here only a result may have changed.
  expect(isFromBefore(a, stateOf([a], { ...stale, review: ran('v1') }))).toBe(false);
  expect(isFromBefore(point('a', { by: 'person' }), stateOf([a], stale))).toBe(false);
});

it('tells a part the person marked from one the AI marked', () => {
  const a = point('a');
  const files = [{ path: 'a.ts', oldPath: 'old/a.ts' }] as FileChange[];
  const part = (by: Part['by'], cover: string): Part => ({
    id: cover,
    title: '',
    summary: '',
    covers: [cover],
    risky: true,
    by,
  });
  const state = stateOf([a], { needsEngineer: ['a'] });
  expect(whoMarked(a, state, files, [part('ai', 'a.ts')])).toBe('ai');
  expect(whoMarked(a, state, files, [part('ai', 'a.ts'), part('person', 'old')])).toBe('person');
  expect(whoMarked(a, stateOf([a]), files, [part('person', 'a.ts')])).toBeNull();
});

it('says why a file was not read instead of who imports it', () => {
  const file = { path: 'a.go', status: 'modified', importedBy: [] } as const;
  expect(importWords({ ...file, importedBy: [] })).toBe('No file imports it');
  expect(importWords({ ...file, importedBy: [], unread: 'Not read.' })).toBe('Not read.');
});
