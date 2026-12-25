import { describe, expect, it } from 'vitest';
import type { FileChange } from './change.ts';
import type { Part } from './parts.ts';
import {
  checkChange,
  engineerPoints,
  evidenceOf,
  isOutOfDate,
  kindOf,
  mergeDraft,
  outcomeOf,
  pointOrder,
  settlePoints,
  standingOf,
  takeDraft,
  type ChangePoint,
  type Example,
  type Outcome,
  type PointDraft,
  type Run,
} from './points.ts';
import { ReviewSchema } from './review.ts';

const file = (
  path: string,
  status: FileChange['status'] = 'modified',
  oldPath?: string,
): FileChange => ({
  path,
  status,
  additions: 1,
  deletions: 0,
  binary: false,
  ...(oldPath !== undefined && { oldPath }),
});
const point = (id: string, files: string[], extra: Partial<ChangePoint> = {}): ChangePoint => ({
  id,
  text: id,
  kind: 'asked',
  files,
  worry: '',
  by: 'ai',
  ...extra,
});
const example = (extra: Partial<Example> = {}): Example => ({
  id: 'e',
  pointId: 'p',
  sentence: '',
  case: 'once',
  given: '',
  measure: '',
  expected: 300,
  sameAsBefore: false,
  script: '',
  by: 'ai',
  at: '',
  ...extra,
});
const run = (side: Run['side'], extra: Partial<Run> = {}): Run => ({
  exampleId: 'e',
  side,
  version: 'v1',
  sha: '',
  at: '',
  ms: 1,
  output: '',
  ...extra,
});
const draft = (text: string, files: string[]): PointDraft => ({
  text,
  files,
  worry: '',
  kind: 'extra',
});
const decision = (
  evidence: string,
  verdict: 'accepted' | 'sent back' | 'engineer' = 'accepted',
) => ({
  verdict,
  note: '',
  by: 'Me',
  at: '',
  evidence,
});
const result = (value: Outcome['result']): Outcome => ({ result: value, why: '' });

describe('outcomeOf', () => {
  it('counts only a run of this example on this version', () => {
    const runs = [
      run('head', { version: 'v0', actual: 300 }),
      run('head', { exampleId: 'other', actual: 300 }),
    ];
    expect(outcomeOf(example(), runs, 'v1')).toEqual({
      result: 'not tried',
      why: 'Not run on this version.',
      expected: 300,
    });
  });

  it('says why a run stopped, also when it says nothing itself', () => {
    const stopped = outcomeOf(example(), [run('head', { problem: 'No module x' })], 'v1');
    expect(stopped).toMatchObject({ result: 'not tried', why: 'It stopped: No module x' });
    expect(outcomeOf(example(), [run('head')], 'v1').result).toBe('not tried');
  });

  it('takes the old code as right when nothing should change', () => {
    const same = example({ sameAsBefore: true, expected: 1, blind: 2 });
    const both = [run('base', { actual: 5 }), run('head', { actual: 5 })];
    expect(outcomeOf(same, both, 'v1')).toMatchObject({ result: 'passed', expected: 5 });
    const other = [run('base', { actual: 5 }), run('head', { actual: 1 })];
    expect(outcomeOf(same, other, 'v1').result).toBe('failed');
    const crashed = [run('base', { problem: 'x' }), run('head', { actual: 1 })];
    expect(outcomeOf(same, crashed, 'v1')).toMatchObject({
      result: 'not tried',
      why: 'The old code gave no value.',
    });
    const older = [run('base', { actual: 5, version: 'v0' }), run('head', { actual: 5 })];
    expect(outcomeOf(same, older, 'v1').result).toBe('not tried');
  });

  it('does not judge when the AI gave two answers, until a person picks one', () => {
    const runs = [run('head', { actual: 300 })];
    const unsure = outcomeOf(example({ blind: 0 }), runs, 'v1');
    expect(unsure).toMatchObject({
      result: 'not tried',
      why: 'The AI gave two answers for what it should be: 300 and 0. Pick one.',
    });
    expect(unsure).not.toHaveProperty('expected');
    expect(outcomeOf(example({ blind: 0, by: 'person' }), runs, 'v1').result).toBe('passed');
    expect(outcomeOf(example({ blind: null }), runs, 'v1').result).toBe('passed');
    expect(outcomeOf(example({ blind: 300 }), runs, 'v1').result).toBe('passed');
  });

  it('compares values, not their text, and forgives rounding', () => {
    const of = (expected: Example['expected'], actual: Run['actual']) =>
      outcomeOf(example({ expected }), [run('head', { actual })], 'v1').result;
    expect(of(0.3, 0.1 + 0.2)).toBe('passed');
    expect(of(100, 100.01)).toBe('failed');
    expect(of('0', 0)).toBe('failed');
    expect(of(null, null)).toBe('passed');
    expect(of(null, 0)).toBe('failed');
    expect(of(0, 0)).toBe('passed');
  });

  it('uses the last run', () => {
    const runs = [run('head', { actual: 1 }), run('head', { actual: 300 })];
    expect(outcomeOf(example(), runs, 'v1').result).toBe('passed');
  });
});

/** Stands for the server's hash of the files as they are now. */
const stamp = (files: string[]): string => files.join(',');

describe('mergeDraft', () => {
  const newIds = () => {
    let n = 0;
    return () => `new-${(n += 1)}`;
  };

  it('keeps a label, a decision and an edited text through three drafts', () => {
    const kept = [
      point('a', ['a.ts'], { label: { kind: 'extra', by: 'Me', at: '' } }),
      point('b', ['b.ts'], { decision: decision('x') }),
      point('c', ['c.ts'], { by: 'person', text: 'Mine' }),
    ];
    const id = newIds();
    let points = [...kept, point('old', ['d.ts'])];
    for (const text of ['one', 'two', 'three'])
      ({ points } = mergeDraft(
        points,
        [draft('again', ['a.ts']), draft(text, ['a.ts', 'd.ts'])],
        id,
        stamp,
      ));
    expect(points.slice(0, 3)).toEqual(kept);
    expect(points.slice(3)).toMatchObject([
      { id: 'new-3', text: 'three', by: 'ai', kind: 'extra', writtenFor: 'a.ts,d.ts' },
    ]);
  });

  it('does not lose a draft on the same files as leftovers a person decided on', () => {
    const rest = point('rest', ['a.ts'], { kind: 'rest', by: 'tool', decision: decision('x') });
    const merged = mergeDraft([rest], [draft('It charges twice.', ['a.ts'])], newIds(), stamp);
    expect(merged.points.map(({ id }) => id)).toEqual(['rest', 'new-1']);
  });

  it('replaces a decided sentence about other code, and keeps what the person said then', () => {
    const then = decision('x', 'sent back');
    const label = { kind: 'asked' as const, by: 'Me', at: '' };
    const old = point('old', ['a.ts', 'b.ts'], {
      text: 'Until 4 hours before.',
      writtenFor: 'older code',
      decision: then,
      label,
    });
    const now = point('now', ['c.ts'], { writtenFor: 'c.ts', decision: decision('y') });
    const drafts = [draft('Until 1 hour before.', ['a.ts']), draft('A new thing.', ['z.ts'])];
    const { points, heirs } = mergeDraft([old, now], drafts, newIds(), stamp);
    expect(points).toMatchObject([
      { id: 'now' },
      { id: 'new-1', text: 'Until 1 hour before.', was: { text: old.text, decision: then }, label },
      { id: 'new-2', text: 'A new thing.' },
    ]);
    expect(points[2]).not.toHaveProperty('was');
    expect([...heirs]).toEqual([['old', 'new-1']]);
    expect(isOutOfDate(old, stamp)).toBe(true);
    expect(isOutOfDate(now, stamp)).toBe(false);
    // A point from before this rule has no stamp. Nobody can say it is out of date.
    expect(isOutOfDate(point('p', ['a.ts']), stamp)).toBe(false);
  });
});

describe('takeDraft', () => {
  const ids = () => {
    let n = 0;
    return () => `new-${(n += 1)}`;
  };

  it('moves an example that must stay to the point in its place, and lists what is gone', () => {
    const then = decision('x', 'sent back');
    const old = [
      point('fees', ['fees.ts'], { writtenFor: 'older', decision: then, worry: 'Too high?' }),
      point('mail', ['mail.ts'], { text: 'Sends a mail.', writtenFor: 'older', decision: then }),
      point('asked', ['a.ts'], { by: 'person' }),
    ];
    const examples = [
      example({ id: 'mine', pointId: 'fees', by: 'person' }),
      example({ id: 'plain', pointId: 'fees' }),
      example({ id: 'lost', pointId: 'mail', by: 'person' }),
    ];
    const files = [file('fees.ts'), file('a.ts')];
    const next = takeDraft(
      { points: old, examples },
      files,
      [draft('Fees.', ['fees.ts'])],
      ids(),
      stamp,
    );
    expect(next.points.map(({ id }) => id)).toEqual(['asked', 'new-1']);
    expect(next.examples.map(({ id, pointId }) => [id, pointId])).toEqual([
      ['mine', 'new-1'],
      // Its point left the change, so it goes to the first point that was asked for.
      ['lost', 'asked'],
    ]);
    expect(next.gone).toEqual([{ text: 'Sends a mail.', decision: then }]);
    expect(next.replaced).toEqual([{ target: 'fees', detail: 'AI guess, replaced: Too high?' }]);
  });
});

describe('settlePoints', () => {
  it('drops what left the change and gives every changed file a point', () => {
    const files = [file('__proto__'), file('a.ts'), file('b.ts'), file('constructor', 'added')];
    const points = [point('p', ['a.ts', 'gone.ts']), point('q', ['gone.ts'])];
    const settled = settlePoints(points, files);
    expect(settled).toMatchObject([
      { id: 'p', files: ['a.ts'] },
      {
        id: 'rest',
        kind: 'rest',
        by: 'tool',
        files: ['__proto__', 'b.ts', 'constructor'],
        text: '3 changed files are in no point.',
      },
    ]);
    expect(settlePoints(settled, files)).toEqual(settled);
    expect(points[0]?.files).toEqual(['a.ts', 'gone.ts']);
  });

  it('names the checks that were changed, removed or moved away, and not the new ones', () => {
    const files = [
      file('src/a.test.ts'),
      file('src/b.spec.tsx', 'removed'),
      file('src/old.ts', 'renamed', 'tests/old.ts'),
      file('tests/new.ts', 'added'),
    ];
    const settled = settlePoints([], files);
    expect(settled).toMatchObject([
      {
        id: 'check',
        files: ['src/a.test.ts', 'src/b.spec.tsx', 'src/old.ts'],
        text: 'Existing checks: 1 file deleted, 2 files changed.',
        serious: true,
      },
      { id: 'rest', files: ['tests/new.ts'] },
    ]);
  });

  it('says so when checks only moved, and does not call that serious', () => {
    const moved = { ...file('tests/b/x.test.ts', 'renamed', 'tests/a/x.test.ts'), additions: 0 };
    const [only] = settlePoints([], [moved]);
    expect(only?.text).toBe('Existing checks: 1 file only moved.');
    expect(only).not.toHaveProperty('serious');
    expect(checkChange(moved)).toBe('moved');
    // With one line different it is not the same check any more.
    expect(checkChange({ ...moved, additions: 1 })).toBe('changed');
    expect(settlePoints([], [moved, file('spec/a.rb', 'removed')])[0]).toMatchObject({
      text: 'Existing checks: 1 file deleted, 1 file only moved.',
      serious: true,
    });
  });

  it('keeps the decisions on its own points', () => {
    const first = settlePoints([], [file('a.ts')]);
    const decided = first.map((item) => ({ ...item, decision: decision('x') }));
    expect(settlePoints(decided, [file('a.ts'), file('b.ts')])).toMatchObject([
      { id: 'rest', files: ['a.ts', 'b.ts'], decision: { evidence: 'x' } },
    ]);
  });
});

describe('evidenceOf', () => {
  const prints = { 'a.ts': '1', 'b.ts': '2' };
  const outcomes = { e: result('passed') };
  const base = evidenceOf(point('p', ['a.ts', 'b.ts']), prints, [example()], outcomes);

  it('stays the same when only words, labels or the order change', () => {
    const other = point('p', ['b.ts', 'a.ts'], {
      text: 'New words',
      label: { kind: 'extra', by: 'Me', at: '' },
    });
    expect(evidenceOf(other, prints, [example({ given: 'x' })], outcomes)).toBe(base);
  });

  it('changes with the code, the files, a result or a value', () => {
    const p = point('p', ['a.ts', 'b.ts']);
    const ran = (actual: number): Record<string, Outcome> => ({
      e: { ...result('failed'), head: run('head', { actual }) },
    });
    const all = [
      base,
      evidenceOf(p, { ...prints, 'a.ts': '9' }, [example()], outcomes),
      evidenceOf(point('p', ['a.ts']), prints, [example()], outcomes),
      evidenceOf(p, prints, [], outcomes),
      evidenceOf(p, prints, [example()], ran(1)),
      evidenceOf(p, prints, [example()], ran(2)),
      evidenceOf(p, prints, [example()], { e: { ...result('passed'), expected: null } }),
    ];
    expect(new Set(all).size).toBe(all.length);
  });

  it('knows a file named __proto__', () => {
    const own = JSON.parse('{"__proto__":"1"}') as Record<string, string>;
    const text = evidenceOf(point('p', ['__proto__']), own, [], {});
    expect(text).toContain('["__proto__","1"]');
  });
});

describe('standingOf', () => {
  it('counts only decisions on the current evidence', () => {
    const points = [
      point('a', ['a.ts'], { decision: decision('now') }),
      point('b', ['b.ts'], { decision: decision('before') }),
      point('c', ['c.ts'], { decision: decision('now', 'sent back') }),
      point('d', ['d.ts'], { decision: decision('now', 'engineer') }),
      point('rest', ['e.ts'], { kind: 'rest', by: 'tool' }),
    ];
    const examples = [
      example({ id: '1', pointId: 'a' }),
      example({ id: '2', pointId: 'b' }),
      example({ id: '3', pointId: 'c' }),
      example({ id: '4', pointId: 'gone' }),
    ];
    const outcomes = { 1: result('passed'), 2: result('failed'), 4: result('failed') };
    const evidence = { a: 'now', b: 'now', c: 'now', d: 'now', rest: 'now' };
    expect(standingOf(points, examples, outcomes, evidence)).toEqual({
      total: 5,
      accepted: 1,
      sentBack: 1,
      engineer: 1,
      open: ['b', 'rest'],
      stale: ['b'],
      notCovered: ['e.ts'],
      passed: 1,
      failed: 1,
      notTried: 1,
      unchecked: ['c', 'd', 'rest'],
      canSign: false,
    });
  });

  it('can be signed only when there are points and all are accepted', () => {
    const accepted = point('a', ['a.ts'], { decision: decision('now') });
    expect(standingOf([accepted], [], {}, { a: 'now' }).canSign).toBe(true);
    expect(standingOf([], [], {}, {}).canSign).toBe(false);
  });
});

describe('the order of points', () => {
  it('puts what needs the person first, whatever order the AI gave', () => {
    const points = [
      point('passed', ['a.ts']),
      point('half', ['z.ts', 'b.ts']),
      point('untried', ['c.ts']),
      point('extra', ['d.ts'], { label: { kind: 'extra', by: 'Me', at: '' } }),
      point('risky', ['e.ts']),
      point('serious', ['g.ts'], { serious: true, breaks: 'Nothing else should change.' }),
      point('check', ['a.test.ts'], { kind: 'check', by: 'tool', serious: true }),
      point('moved', ['b.test.ts'], { kind: 'check', by: 'tool' }),
      point('failed', ['f.ts']),
    ];
    const of = (id: string, pointId: string) => example({ id, pointId });
    const examples = [of('1', 'passed'), of('2', 'half'), of('3', 'half'), of('4', 'failed')];
    const outcomes = { 1: result('passed'), 2: result('passed'), 4: result('failed') };
    const ids = (list: ChangePoint[]) =>
      pointOrder(list, examples, outcomes, ['risky', 'failed']).map(({ id }) => id);
    const wanted = [
      'check',
      'failed',
      'serious',
      'risky',
      'extra',
      'moved',
      'half',
      'untried',
      'passed',
    ];
    expect(ids(points)).toEqual(wanted);
    expect(ids(points.toReversed())).toEqual(wanted);
  });

  it('lets the label of the person win', () => {
    expect(kindOf(point('p', []))).toBe('asked');
    expect(kindOf(point('p', [], { label: { kind: 'extra', by: 'Me', at: '' } }))).toBe('extra');
  });

  it('asks for an engineer when a file sits in a risky part or was moved out of one', () => {
    const billing: Part = {
      id: 'part:billing',
      title: 'Billing',
      summary: '',
      covers: ['billing'],
      risky: true,
      by: 'person',
    };
    const files = [
      file('billing/a.ts'),
      file('ui/b.ts', 'renamed', 'billing/b.ts'),
      file('ui/c.ts'),
    ];
    const points = [point('a', ['billing/a.ts']), point('b', ['ui/b.ts']), point('c', ['ui/c.ts'])];
    expect(engineerPoints(points, files, [billing])).toEqual(['a', 'b']);
    // The AI's own mark is a guess about a whole part. It asks for nobody.
    expect(engineerPoints(points, files, [{ ...billing, by: 'ai' }])).toEqual([]);
  });
});

describe('a saved review', () => {
  const old = {
    schema: 1,
    id: 'r',
    title: 't',
    intent: '',
    base: { ref: 'main', sha: 'a' },
    head: { ref: 'topic', sha: 'b' },
    author: 'Me',
    createdAt: '',
    files: {},
    log: [],
  };

  it('opens unchanged when it has no points', () => {
    expect(ReviewSchema.parse(old)).toEqual(old);
  });

  it('keeps what was served for a file named __proto__', () => {
    const served = JSON.parse('{"files":{"__proto__":"f"},"points":{}}') as unknown;
    const read = ReviewSchema.parse({ ...old, served });
    expect(Object.entries(read.served?.files ?? {})).toEqual([['__proto__', 'f']]);
  });
});
