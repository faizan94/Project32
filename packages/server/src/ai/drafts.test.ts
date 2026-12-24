import { describe, expect, it, vi } from 'vitest';
import type { Part, PartsDraft, ReviewState, WorkRequest } from '@p32/core';
import { commitAll, git, makeRepo, openApp, tempFolder, writeIn } from '../test-folder.ts';
import { draftPoints } from './points.ts';

// Each step reads the whole change with git, which is slow on a busy computer.
vi.setConfig({ testTimeout: 90_000 });

type Answer = unknown | ((asked: WorkRequest) => unknown);
const INTENT = 'Charge for use, not per seat. Nothing else should change.';

/** A review of a few changed files, with an AI that gives the listed answers one by one. */
async function open(files = ['src/a.ts', 'src/b ü.ts', 'src/c.ts'], intent = INTENT) {
  const root = tempFolder();
  makeRepo(root);
  for (const path of [...files, 'src/near.ts']) writeIn(root, path, 'old\n');
  writeIn(root, 'src/near.ts', "import './a.ts';\nexport const NEAR = 1;\n");
  commitAll(root);
  git(root, 'checkout', '-q', '-b', 'topic');
  for (const path of files) writeIn(root, path, 'new\n');
  commitAll(root);
  const app = await openApp(root);
  const { data } = await app.start('main', 'topic', intent);
  const reviewId = data.review.id;
  const answers = (...list: Answer[]): WorkRequest[] => {
    const asked: WorkRequest[] = [];
    app.project.worker.run = async (work) => {
      asked.push(work);
      const next = list.length > 1 ? list.shift() : list[0];
      const answer = await (typeof next === 'function' ? next(work) : next);
      return { text: '', data: answer, model: work.model ?? '', durationMs: 1 };
    };
    return asked;
  };
  const draft = (what: 'points' | 'examples') =>
    app.call<ReviewState & { error?: string }>('POST', `/ai/${what}`, { reviewId });
  const aiPoints = (state: ReviewState) => (state.review.points ?? []).filter((p) => p.by === 'ai');
  return { ...app, root, reviewId, answers, draft, aiPoints };
}
const point = (text: string, files: string[], more = {}) => ({
  text,
  kind: 'asked',
  files,
  worry: '',
  ...more,
});
const example = (given: string, more = {}) => ({
  sentence: 'Charge for use, not per seat.',
  case: 'once',
  given,
  measure: 'cents',
  expected: 300,
  sameAsBefore: false,
  script: 'export default () => 300;',
  pointId: 'p1',
  ...more,
});

describe('points from the AI', () => {
  it('hold only files that changed, and take nothing the AI may not say', async () => {
    const { answers, draft, aiPoints } = await open();
    answers({
      points: [
        point('Bills follow use', ['src/a.ts:3', 'b ü.ts', 'src/nope.ts'], {
          worry: 'Twice?',
          id: 'rest',
          by: 'person',
          label: { kind: 'asked', by: 'AI', at: 'x' },
          decision: { verdict: 'accepted', note: '', by: 'AI', at: 'x', evidence: 'x' },
          result: 'passed',
        }),
        point('Made up', ['src/nope.ts']),
        point('C is new', ['src/c.ts'], { kind: 'extra' }),
        { text: 'broken' },
      ],
      runs: [{ exampleId: 'x' }],
    });
    const { status, data } = await draft('points');
    expect(status).toBe(200);
    expect(aiPoints(data)).toEqual([
      {
        id: expect.stringMatching(/^p-/),
        text: 'Bills follow use',
        kind: 'asked',
        files: ['src/a.ts', 'src/b ü.ts'],
        worry: 'Twice?',
        by: 'ai',
      },
      {
        id: expect.stringMatching(/^p-/),
        text: 'C is new',
        kind: 'extra',
        files: ['src/c.ts'],
        worry: '',
        by: 'ai',
      },
    ]);
    expect(data.standing).toMatchObject({ accepted: 0, notCovered: [] });
    expect(data.review.runs ?? []).toEqual([]);
  });

  it('ask once more for files that were left out, then show what is still left', async () => {
    const { answers, draft, aiPoints } = await open();
    const asked = answers(
      { points: [point('One', ['src/a.ts'])] },
      { points: [point('one', ['src/b ü.ts'])] },
    );
    const { data } = await draft('points');
    expect(asked).toHaveLength(2);
    expect(asked[1]?.prompt).toContain('- One');
    expect(asked[1]?.prompt).toContain('src/c.ts');
    expect(asked[1]?.prompt).not.toContain('modified src/a.ts');
    expect(aiPoints(data).map((p) => [p.text, p.files])).toEqual([
      ['One', ['src/a.ts', 'src/b ü.ts']],
    ]);
    expect(data.standing.notCovered).toEqual(['src/c.ts']);
  });

  it('never replace what the person said, over three drafts', async () => {
    const { answers, draft, aiPoints, call, reviewId } = await open();
    const all = [
      point('One', ['src/a.ts'], { worry: 'Old worry' }),
      point('Two', ['src/b ü.ts']),
      point('Three', ['src/c.ts'], { worry: 'Lost worry' }),
    ];
    answers({ points: all });
    const first = aiPoints((await draft('points')).data);
    const at = (i: number) => `/reviews/${reviewId}/points/${first[i]?.id}`;
    await call('PATCH', at(0), { label: 'extra' });
    await call('PATCH', at(1), { text: 'My own words' });
    const asked = answers({ points: all });
    await draft('points');
    const { data } = await draft('points');
    const byId = new Map(data.review.points?.map((p) => [p.id, p]));
    expect(byId.get(first[0]!.id)).toMatchObject({
      text: 'One',
      label: { kind: 'extra', by: 'Tester' },
    });
    expect(byId.get(first[1]!.id)).toMatchObject({ text: 'My own words', by: 'person' });
    expect(byId.has(first[2]!.id)).toBe(false);
    expect(data.review.points).toHaveLength(3);
    expect(asked[0]?.prompt).toContain('- My own words');
    // The record still names a worry that a new draft replaced.
    expect(data.review.log.some((e) => e.detail?.includes('Lost worry'))).toBe(true);
  });

  it('are at most seven, and only grouped by number, so no file moves', async () => {
    const files = Array.from({ length: 9 }, (_, i) => `src/f${i}.ts`);
    const { answers, draft, aiPoints } = await open(files);
    const nine = files.map((file, i) =>
      point(`P${i}`, [file], i === 1 ? { kind: 'extra', worry: 'W1' } : {}),
    );
    const groups = [
      { text: 'Together', numbers: [1, 2, 3], files: ['src/evil.ts'] },
      ...[4, 5, 6, 7, 8].map((n) => ({ text: 'x', numbers: [n] })),
      { text: 'Again', numbers: [1, 99] },
    ];
    const asked = answers({ points: nine }, { groups });
    const { data } = await draft('points');
    expect(asked[1]?.prompt).not.toContain('src/');
    const points = aiPoints(data);
    expect(points).toHaveLength(7);
    expect(points[0]).toMatchObject({
      text: 'Together',
      kind: 'extra',
      worry: 'W1',
      files: ['src/f0.ts', 'src/f1.ts', 'src/f2.ts'],
    });
    expect(points.map((p) => p.text).slice(1)).toEqual(['P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
    expect(data.standing.notCovered).toEqual([]);
  });

  it('are read in parts when the change is big', async () => {
    const { project, reviewId } = await open();
    const review = (await project.store.readReview(reviewId))!;
    const { files } = await project.reviewChange(review);
    const big = files.map((file) => ({ ...file, additions: 1000 }));
    const prompts: string[] = [];
    const drafts = await draftPoints(project, review, big, [], 7, async (_, prompt) => {
      prompts.push(prompt);
      return {
        points: [
          point(
            `P${prompts.length}`,
            files.map((f) => f.path),
          ),
        ],
      };
    });
    expect(prompts).toHaveLength(3);
    expect(drafts).toHaveLength(3);
  });

  it('are not saved when the code changed while the AI read it, or the review was closed', async () => {
    const { root, answers, draft, state, reviewId, close } = await open();
    answers(() => {
      writeIn(root, 'src/a.ts', 'newer\n');
      commitAll(root);
      return { points: [point('One', ['src/a.ts', 'src/b ü.ts', 'src/c.ts'])] };
    });
    const { status, data } = await draft('points');
    expect([status, data.error]).toEqual([
      409,
      'The code changed while the AI read it. Try again.',
    ]);
    expect((await state(reviewId)).data.review.points).toBeUndefined();
    answers(async () => {
      expect((await close(reviewId, 'rejected')).status).toBe(200);
      return { points: [point('One', ['src/a.ts', 'src/b ü.ts', 'src/c.ts'])] };
    });
    expect((await draft('points')).status).toBe(409);
    expect((await state(reviewId)).data.review.points).toBeUndefined();
  });
});

describe('examples from the AI', () => {
  const ready = async (intent?: string) => {
    const app = await open(undefined, intent);
    app.answers({
      points: [
        point('Extra', ['src/a.ts'], { kind: 'extra', worry: 'Secret worry' }),
        point('Asked', ['src/b ü.ts', 'src/c.ts']),
      ],
    });
    const points = app.aiPoints((await app.draft('points')).data);
    return { ...app, points };
  };

  it('need to know what was wanted, and points to stand under', async () => {
    const without = await open(undefined, '');
    expect((await without.draft('examples')).data.error).toBe('Write what you wanted first.');
    const { draft } = await open();
    expect((await draft('examples')).data.error).toBe('Draft the points first.');
  });

  it('come with a second answer from an AI that saw no code and no first answer', async () => {
    const { answers, draft, points } = await ready();
    const asked = answers(
      {
        examples: [
          example('Used 100', { result: 'passed', blind: 300, by: 'person', id: 'mine' }),
          example('Month two', { case: 'again', pointId: 'p9' }),
          example('Refund', {
            sameAsBefore: true,
            case: 'before',
            expected: 'refused',
            sentence: '"nothing else should change"',
          }),
          example('Text', { expected: 'Refused' }),
          example('Invented', { sentence: 'Send a mail.' }),
          example('Bad case', { case: 'maybe' }),
        ],
      },
      {
        answers: [
          { id: 'c1', expected: '300', why: '' },
          { id: 'c2', expected: 0, why: '' },
          { id: 'c4', expected: 'refused', why: '' },
        ],
      },
    );
    const { status, data } = await draft('examples');
    expect(status).toBe(200);
    expect(asked).toHaveLength(2);
    // The checker must look for itself, and the blind one must not see what the code does.
    expect(asked[0]?.prompt).not.toContain('Secret worry');
    expect(asked[0]?.prompt).toContain('export const NEAR = 1;');
    // It can only be about what the person wrote.
    expect(JSON.stringify(asked[0]?.schema)).toContain(
      '"enum":["Charge for use, not per seat.","Nothing else should change."]',
    );
    expect(asked[1]?.prompt).toContain('c2: Month two');
    for (const word of ['300', 'src/', 'export', 'Refund'])
      expect(asked[1]?.prompt).not.toContain(word);

    const [used, two, refund, text, ...none] = data.review.examples ?? [];
    expect(none).toEqual([]);
    expect(used).toMatchObject({
      id: expect.stringMatching(/^e-/),
      pointId: points[0]?.id,
      blind: 300,
      by: 'ai',
    });
    expect(used).not.toHaveProperty('result');
    expect(two).toMatchObject({ pointId: points[1]?.id, blind: 0 }); // unknown point: the first asked one
    expect(refund).not.toHaveProperty('blind');
    expect(text?.blind).toBe('Refused');
    expect(data.outcomes[two!.id]).toMatchObject({ result: 'not tried' });
    expect(data.standing).toMatchObject({ passed: 0, failed: 0, notTried: 4 });
    expect(data.review.log.at(-1)?.detail).toContain('1 left out');
  });

  it('are left out when an error could pass for a value', async () => {
    const { answers, draft } = await ready();
    const refusal = 'export default ({ attempt }) => attempt(() => pay());';
    answers({
      examples: [
        example('Good'),
        example('Refusal', { script: refusal, sameAsBefore: true }),
        example('No old value', { script: refusal }),
        example('Catch', { script: 'export default () => { try { pay(); } catch {} return 0; };' }),
        example('Then', { script: 'export default () => pay().then(() => 1, () => 0);' }),
      ],
    });
    const { data } = await draft('examples');
    expect(data.review.examples?.map(({ given }) => given)).toEqual(['Good', 'Refusal']);
    expect(data.review.log.at(-1)?.detail).toContain('3 left out: could take an error for a value');
  });

  it('do not replace one the person corrected, not even with new points', async () => {
    const { answers, draft, call, reviewId } = await ready();
    answers({ examples: [example('First'), example('Second')] });
    const [first] = (await draft('examples')).data.review.examples ?? [];
    await call('PATCH', `/reviews/${reviewId}/examples/${first?.id}`, { expected: 0 });
    const asked = answers({ examples: [example('Third')] });
    const { data } = await draft('examples');
    expect(asked[0]?.prompt).toContain('- First');
    expect(data.review.examples?.map((e) => [e.given, e.expected])).toEqual([
      ['First', 0],
      ['Third', 300],
    ]);
    answers({ points: [point('Fresh', ['src/a.ts', 'src/b ü.ts', 'src/c.ts'])] });
    const after = (await draft('points')).data;
    expect(after.review.examples).toMatchObject([
      { id: first?.id, expected: 0, by: 'person', pointId: after.review.points?.[0]?.id },
    ]);
  });

  it('are not saved when the second AI fails', async () => {
    const { answers, draft, state, reviewId } = await ready();
    answers({ examples: [example('First')] }, () => Promise.reject(new Error('Limit reached')));
    expect((await draft('examples')).status).toBe(503);
    expect((await state(reviewId)).data.review.examples ?? []).toEqual([]);
  });
});

describe('parts from the AI', () => {
  it('cover only what is there, each place once, and are not saved', async () => {
    const { answers, call, project } = await open([
      'src/billing/a.ts',
      'src/auth/b.ts',
      'lib/c.ts',
    ]);
    const mine: Part = {
      id: 'part:mine',
      title: 'Sign in',
      summary: '',
      covers: ['src/auth'],
      risky: true,
      by: 'person',
    };
    const { data: overlay } = await call<object>('GET', '/overlay');
    await call('PUT', '/overlay', { ...overlay, parts: [mine] });
    const part = (key: string, covers: string[]) => ({
      key,
      title: key,
      summary: 'x',
      covers,
      risky: false,
      by: 'person',
    });
    const asked = answers({
      parts: [
        part('Billing', ['src/billing/', 'src/nope', 'src/auth']),
        part('Again', ['src/billing', './lib']),
        part('Empty', ['none']),
      ],
    });
    const { status, data } = await call<PartsDraft>('POST', '/ai/parts', {});
    expect(status).toBe(200);
    expect(asked[0]?.prompt).toContain('- src/billing (a.ts)');
    expect(asked[0]?.prompt).toContain('Sign in');
    expect(data.parts).toEqual([
      mine,
      {
        id: 'part:billing',
        title: 'Billing',
        summary: 'x',
        covers: ['src/billing'],
        risky: false,
        by: 'ai',
      },
      { id: 'part:again', title: 'Again', summary: 'x', covers: ['lib'], risky: false, by: 'ai' },
    ]);
    expect((await project.store.readOverlay()).parts).toEqual([mine]);
  });
});
