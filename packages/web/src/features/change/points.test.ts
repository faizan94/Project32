import { describe, expect, it } from 'vitest';
import { evidence, example, failed, passed, point, stateOf } from './fixtures.ts';
import { importWords } from './PointFiles.tsx';
import {
  groupedPoints,
  nextOpen,
  orderedPoints,
  pickPoint,
  whatIsWrong,
  whyNoDecision,
  whyNote,
  withoutExamples,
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

it('puts a failed point first, each under what is known about it', () => {
  const points = [
    point('a'),
    point('b'),
    point('c', { serious: true, worry: 'Anyone may read it.' }),
    point('d', { kind: 'extra' }),
  ];
  const state = stateOf(points, {
    review: { examples: [example('x', 'b'), example('y', 'a')] },
    outcomes: { x: failed, y: passed },
  });
  const ordered = orderedPoints(state);
  expect(ordered.map(({ id }) => id)).toEqual(['b', 'c', 'd', 'a']);
  expect(
    groupedPoints(ordered, state).map(({ group, points: in_ }) => [group, in_.length]),
  ).toEqual([
    ['failed', 1],
    ['problem', 1],
    ['extra', 1],
    ['passed', 1],
  ]);
});

describe('a decision', () => {
  const a = point('a');
  const state = stateOf([a]);
  it('needs the evidence on screen', () => {
    expect(whyNoDecision('accepted', undefined, state)).toContain('still loading');
    expect(whyNoDecision('accepted', evidence(a), state)).toBe('');
  });
  it('is refused for every verdict when the evidence is an old one', () => {
    const moved = { ...state, evidence: { a: 'e2' } };
    for (const verdict of ['accepted', 'sent back', 'engineer'] as const)
      expect(whyNoDecision(verdict, evidence(a), moved)).toContain('Look at this point again');
  });
  it('cannot accept a sentence about older code, but can say it needs changes', () => {
    const old = { ...state, outOfDate: ['a'] };
    expect(whyNoDecision('accepted', evidence(a), old)).toContain('Read the new version first');
    expect(whyNoDecision('sent back', evidence(a), old)).toBe('');
    expect(whyNoDecision('engineer', evidence(a), old)).toBe('');
  });
  it('is off in a closed change', () => {
    const closed = stateOf([a], { review: { approval: {} } });
    expect(whyNoDecision('accepted', evidence(a), closed)).toContain('closed');
  });
});

it('asks for a reason to accept what the server asks one for', () => {
  const a = point('a');
  const with_ = (more: Parameters<typeof evidence>[1]) => whyNote(evidence(a, more));
  expect(with_({ examples: [{ example: example('x', 'a'), outcome: failed }] })).toContain(
    'failed',
  );
  const unsure = example('x', 'a', { expected: 300, blind: 0 });
  expect(with_({ examples: [{ example: unsure, outcome: passed }] })).toContain('two answers');
  expect(with_({ examples: [{ example: example('x', 'a'), outcome: passed }] })).toBe('');
  const tool = { by: 'tool' } as const;
  expect(whyNote(evidence(point('check', { ...tool, kind: 'check', serious: true })))).toContain(
    'deleted or changed',
  );
  expect(whyNote(evidence(point('check', { ...tool, kind: 'check' })))).toBe('');
  expect(whyNote(evidence(point('rest', { ...tool, kind: 'rest' })))).toContain('Nobody described');
});

it('starts the note on "Needs changes" with what failed, else with the doubt', () => {
  const a = point('a', { worry: 'Month two may be billed again.' });
  expect(whatIsWrong(evidence(a))).toBe('Month two may be billed again.');
  const bad = evidence(a, { examples: [{ example: example('x', 'a'), outcome: failed }] });
  expect(whatIsWrong(bad)).toBe('Month two, no use Should be 0, is 300.');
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
  const edited = point('a', { text: 'My words', by: 'person' });
  expect(withPoint(evidence(point('a')), edited).point).toEqual(edited);
});

it('knows the points the AI may write examples for that have none', () => {
  const points = [point('a'), point('rest', { by: 'tool', kind: 'rest' })];
  expect(withoutExamples(stateOf(points)).map(({ id }) => id)).toEqual(['a']);
  expect(withoutExamples(stateOf(points, { review: { examples: [example('x', 'a')] } }))).toEqual(
    [],
  );
});

it('says why a file was not read instead of who imports it', () => {
  const file = { path: 'a.go', status: 'modified', importedBy: [] } as const;
  expect(importWords({ ...file, importedBy: [] })).toBe('No file imports it');
  expect(importWords({ ...file, importedBy: [], unread: 'Not read.' })).toBe('Not read.');
});
