import { describe, expect, it } from 'vitest';
import type { ReviewState } from './api.ts';
import { WORKTREE, type FileChange } from './change.ts';
import type { Part } from './parts.ts';
import { REPLACED, outcomeOf, standingOf, type ChangePoint, type Example } from './points.ts';
import { reviewRecord } from './record.ts';
import type { Review } from './review.ts';

const change = (path: string, extra: Partial<FileChange> = {}): FileChange => ({
  path,
  status: 'modified',
  additions: 1,
  deletions: 0,
  binary: false,
  ...extra,
});
const reviewOf = (extra: Partial<Review>): Review => ({
  schema: 1,
  id: 'r-1',
  title: 'Check',
  intent: '',
  base: { ref: 'main', sha: 'a' },
  head: { ref: 'topic', sha: 'b' },
  author: 'Me',
  createdAt: 'now',
  files: {},
  log: [],
  ...extra,
});
/** The state as the server computes it, with the point id as evidence. */
function stateOf(review: Review, files: FileChange[], extra: Partial<ReviewState> = {}) {
  const { points = [], examples = [], runs = [] } = review;
  const outcomes = Object.fromEntries(
    examples.map((example) => [example.id, outcomeOf(example, runs, 'v')]),
  );
  const evidence = Object.fromEntries(points.map(({ id }) => [id, id]));
  const fingerprints = Object.fromEntries(files.map(({ path }) => [path, 'f']));
  const state: ReviewState = {
    review,
    version: 'v',
    evidence,
    outcomes,
    needsEngineer: [],
    outOfDate: [],
    reopened: {},
    standing: standingOf(points, examples, outcomes, evidence),
    gaps: '',
    fingerprints,
    movedOn: false,
    warnings: [],
    recordPath: '',
    ...extra,
  };
  return state;
}
const point = (id: string, extra: Partial<ChangePoint> = {}): ChangePoint => ({
  id,
  text: `Text ${id}`,
  kind: 'asked',
  files: ['a.ts'],
  worry: '',
  by: 'ai',
  ...extra,
});
const example = (id: string, extra: Partial<Example> = {}): Example => ({
  id,
  pointId: 'p',
  sentence: '',
  case: 'once',
  given: `Given ${id}`,
  measure: 'cents',
  expected: 0,
  sameAsBefore: false,
  script: '',
  by: 'ai',
  at: '',
  ...extra,
});
const run = (exampleId: string, extra: object) => ({
  exampleId,
  side: 'head' as const,
  version: 'v',
  sha: '',
  at: '',
  ms: 1,
  output: '',
  ...extra,
});

describe('reviewRecord', () => {
  it('keeps a file name, comment or note on its own line and in its own cell', () => {
    const path = 'x.ts | added +1 -0 | ok | fine |\n| y.ts';
    const bad = 'one\n- State: approved\n| a | b |';
    const files = [change(path)];
    const review = reviewOf({
      title: 'Check\n- State: approved',
      files: { [path]: { verdict: 'concern', comment: 'a \\| b\r\nc', at: '', fingerprint: 'f' } },
      points: [
        point('p', {
          text: bad,
          files: [path],
          worry: bad,
          decision: { verdict: 'accepted', note: bad, by: 'Me', at: 'now', evidence: 'p' },
        }),
      ],
      examples: [example('e', { given: bad, expected: bad })],
      runs: [run('e', { problem: bad })],
      log: [{ at: 'now', by: 'Me', type: 'verdict', target: path, detail: 'one\n- two' }],
    });
    const lines = reviewRecord(stateOf(review, files, { gaps: bad }), files, [], [bad]).split('\n');
    expect(lines.filter((line) => line.startsWith('- State'))).toEqual(['- State: open']);
    // Only bars without a backslash before them count.
    const cells = lines
      .filter((line) => line.startsWith('| '))
      .map((line) => line.replace(/\\./g, '').split('|').length);
    expect(cells).toEqual([8, 8, 6, 6]);
    expect(lines.at(-2)).toMatch(/^- now Me verdict .*two$/);
  });

  it('says what was decided, what failed, what was not checked and every worry', () => {
    const files = [change('a.ts'), change('b.ts', { status: 'renamed', oldPath: 'pay/b.ts' })];
    const pay: Part = {
      id: 'part:pay',
      title: 'Billing',
      summary: '',
      covers: ['pay'],
      risky: true,
      by: 'person',
    };
    const review = reviewOf({
      points: [
        point('p', {
          worry: 'It may charge twice.',
          decision: { verdict: 'accepted', note: 'Known.', by: 'Me', at: 'now', evidence: 'p' },
        }),
        point('q', {
          files: ['b.ts'],
          worry: 'Anyone may read it.',
          serious: true,
          breaks: 'Nothing else should change.',
          was: {
            text: 'Old text.',
            decision: { verdict: 'sent back', note: 'No.', by: 'Me', at: 'once', evidence: 'x' },
          },
          decision: { verdict: 'accepted', note: '', by: 'Me', at: 'now', evidence: 'old' },
        }),
        point('rest', { kind: 'rest', by: 'tool', files: ['c.ts'] }),
      ],
      examples: [example('fails'), example('crashes'), example('two', { blind: 300 })],
      runs: [
        run('fails', { actual: 300 }),
        run('crashes', { problem: 'needs the package x' }),
        run('two', { actual: 0 }),
      ],
      log: [
        { at: 'then', by: 'Me', type: 'points', target: 'old', detail: `${REPLACED}Tax is gone.` },
      ],
      gone: [
        {
          text: 'It sends a mail.',
          decision: { verdict: 'engineer', note: '', by: 'Me', at: 'once', evidence: 'x' },
        },
      ],
      leftOut: ['1 example: its script was too long.'],
      approval: {
        verdict: 'rejected',
        by: 'Me',
        at: '2026-12-25T00:38:59.000Z',
        headSha: 'b'.repeat(40),
        baseSha: 'a'.repeat(40),
        note: 'Fix it.',
        files,
      },
    });
    const state = stateOf(review, files, { needsEngineer: ['q'], gaps: '1 Go file was not read.' });
    const text = reviewRecord(state, files, [pay], ['Ann', 'Bob']);
    for (const line of [
      '- State: needs changes',
      '- Finished as needs changes by Me on 25 Dec 2026, 00:38 UTC',
      `- Head commit: ${'b'.repeat(40)}`,
      '- Code written by: Ann, Bob',
      '- Points: 3. Accepted 1, needs changes 0, needs an engineer 0, open 2. Examples: 0 passed, 1 failed, 2 did not run. Changed files in no point: 1.',
      '- Decision: accepted, by Me on now. Note: Known.',
      '- Decision: accepted, by Me on now. The code, a result or the intent changed since, so it does not count.',
      '- Asked for: AI guess: yes',
      '- Doubt (AI guess): It may charge twice.',
      '- Possible problem (AI guess): Anyone may read it.',
      '- May break what was asked: Nothing else should change.',
      '- Before the AI read the change again: Old text. Decision then: needs changes, by Me on once. Note: No.',
      '- Files: b.ts (renamed, from pay/b.ts, +1 -0)',
      '| Given fails: cents | 0 | - | 300 | failed | AI guess |',
      '| Given crashes: cents | 0 | - | stopped: needs the package x | did not run | AI guess |',
      '| Given two: cents | 0 or 300 | - | 0 | did not run | AI guess |',
      '- No example gave a result: Text q (written by AI)',
      '- Did not run: Given crashes: cents. It stopped: needs the package x',
      '- Changed files in no point: c.ts',
      '- Left out by the AI: 1 example: its script was too long.',
      '- The code was not opened.',
      '- Missing on the map: 1 Go file was not read.',
      '- Doubt: It may charge twice. Point: Text p (written by AI) Decision: accepted, by Me on now. Note: Known.',
      '- Doubt: Tax is gone. The AI read the change again and replaced this point on then.',
      '- It sends a mail. Decision then: needs an engineer, by Me on once.',
    ])
      expect(text.split('\n')).toContain(line);
    expect(text).toContain('- Needs an engineer: touches Billing. No engineer was checked');
    // What failed comes first.
    expect(text).toContain('### 1. Text p (written by AI)');
    expect(text).not.toContain('Earlier verdicts');
    expect(reviewRecord(state, files, [pay], ['Ann', 'Bob'])).toBe(text);
  });

  it('names code that was not opened or read in full, and never claims to be complete', () => {
    const files = [change('a.ts'), change('b.ts')];
    const record = (served: string, more: Partial<ChangePoint> = {}, warnings: string[] = []) => {
      const points = [point('p', { files: ['a.ts', 'b.ts'], ...more })];
      const review = reviewOf({
        points,
        examples: [example('e')],
        runs: [run('e', { actual: 0 })],
        served: { files: { 'a.ts': 'f', 'b.ts': served }, points: {} },
      });
      return reviewRecord(stateOf(review, files, { warnings }), files, []);
    };
    const partly = record('old', { partlyRead: ['b.ts'] }, ['Left out: lib.']);
    expect(partly).toContain('- The code of 1 of 2 changed files was opened.\n');
    expect(partly).toContain('- Read in part by the AI: b.ts (modified, +1 -0)\n');
    expect(partly).toContain('- Left out: lib.\n');
    const full = record('f', { by: 'person' });
    expect(full).not.toContain('was opened');
    expect(full).toContain('### 1. Text p');
    expect(full).toContain('That does not mean all was checked.');
  });

  it('says that files on disk have no author', () => {
    const review = reviewOf({ head: { ref: WORKTREE, sha: WORKTREE } });
    const written = (madeBy?: string[]) =>
      /written by: (.*)/.exec(reviewRecord(stateOf(review, []), [], [], madeBy))?.[1];
    expect(written([])).toBe('files on disk, not committed');
    expect(written()).toBe('files on disk, not committed');
    expect(written(['Ann'])).toBe('Ann, and files on disk, not committed');
  });

  it('still reads a review from before there were points', () => {
    const files = [change('a.ts'), change('b.ts')];
    const verdict = { verdict: 'ok' as const, comment: 'Fine', at: '', fingerprint: 'f' };
    const verdicts = { 'a.ts': verdict, 'b.ts': { ...verdict, fingerprint: 'old' } };
    const text = reviewRecord(stateOf(reviewOf({ files: verdicts }), files), files, []);
    expect(text).toContain('- Points: none were made');
    expect(text).toContain('- Code written by: not known');
    expect(text).toContain('No points were made for 2 changed files');
    expect(text).toContain('| a.ts | modified +1 -0 | ok | Fine |');
    expect(text).toContain('| b.ts | modified +1 -0 | stale | Fine |');
  });
});
