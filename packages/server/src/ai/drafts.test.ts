import { describe, expect, it, vi } from 'vitest';
import type { Part, PartsDraft, ReviewState, WorkRequest } from '@p32/core';
import { commitAll, git, makeRepo, openApp, tempFolder, writeIn } from '../test-folder.ts';
import { ownWords } from './answer.ts';
import { clipPatch } from './context.ts';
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
        writtenFor: expect.stringMatching(/^[0-9a-f]{32}$/),
      },
      {
        id: expect.stringMatching(/^p-/),
        text: 'C is new',
        kind: 'extra',
        files: ['src/c.ts'],
        worry: '',
        by: 'ai',
        writtenFor: expect.stringMatching(/^[0-9a-f]{32}$/),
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

  it('are as many as the change has, and none is cut', async () => {
    const files = Array.from({ length: 12 }, (_, i) => `src/f${i}.ts`);
    const { answers, draft, aiPoints } = await open(files);
    const asked = answers({ points: files.map((file, i) => point(`P${i}`, [file])) });
    const { data } = await draft('points');
    expect(asked).toHaveLength(1);
    expect(aiPoints(data).map((p) => p.text)).toEqual(files.map((_, i) => `P${i}`));
    expect(data.standing.notCovered).toEqual([]);
  });

  it('call a worry serious only when the AI said so, and name only a sentence the person wrote', async () => {
    const { answers, draft, aiPoints } = await open();
    answers({
      points: [
        point('One', ['src/a.ts'], {
          worry: 'Others pay more.',
          serious: true,
          breaks: 'nothing else should change',
        }),
        point('Two', ['src/b ü.ts'], { worry: 'Odd.', serious: true, breaks: 'Be nice.' }),
        point('Three', ['src/c.ts'], { serious: true, breaks: 'Nothing else should change.' }),
      ],
    });
    const [one, two, three] = aiPoints((await draft('points')).data);
    expect(one).toMatchObject({ serious: true, breaks: 'nothing else should change' });
    expect(two).toMatchObject({ serious: true });
    expect(two).not.toHaveProperty('breaks');
    // Without a worry there is nothing that could be serious.
    expect(three).not.toHaveProperty('serious');
    expect(three).not.toHaveProperty('breaks');
  });

  it('are read in parts when the change is big', async () => {
    const { project, reviewId } = await open();
    const review = (await project.store.readReview(reviewId))!;
    const { files } = await project.reviewChange(review);
    const big = files.map((file) => ({ ...file, additions: 1000 }));
    const prompts: string[] = [];
    const drafts = await draftPoints(project, review, big, [], async (_, prompt) => {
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

describe('what the AI got only a part of', () => {
  it('is named on the point', async () => {
    const { root, answers, draft, aiPoints } = await open();
    const long = `${'const x = 1;\n'.repeat(1_200)}export const refundEverybody = true;\n`;
    writeIn(root, 'src/löng file.ts', long);
    commitAll(root);
    const files = ['src/a.ts', 'src/b ü.ts', 'src/c.ts'];
    const asked = answers({ points: [point('Long', ['src/löng file.ts']), point('Rest', files)] });
    const points = aiPoints((await draft('points')).data);
    expect(asked[0]?.prompt).not.toContain('refundEverybody');
    expect(points.find(({ text }) => text === 'Long')?.partlyRead).toEqual(['src/löng file.ts']);
    expect(points.find(({ text }) => text === 'Rest')).not.toHaveProperty('partlyRead');
  });

  it('counts every file after the limit of the whole diff', () => {
    const files = ['a.ts', 'b.ts', 'c.ts'].map((path) => ({
      ...{ path, status: 'modified' as const, binary: false },
      ...{ additions: 1, deletions: 0 },
    }));
    const part = (path: string, size: number) =>
      `diff --git a/${path} b/${path}\n${'+x\n'.repeat(size)}`;
    const patch = part('a.ts', 10) + part('b.ts', 40_000) + part('c.ts', 1);
    expect(clipPatch(patch, files).partly).toEqual(['b.ts', 'c.ts']);
    // A name that git writes in another way: nobody can tell which file it is.
    const odd = `diff --git "a/\\t" "b/\\t"\nnew file mode 100644\n${'+x\n'.repeat(9_000)}`;
    expect(clipPatch(odd, files).partly).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });
});

it('leaves out what the AI may not claim', () => {
  expect(ownWords('Proven  safe, low-risk and has no side effect.')).toBe(
    '(claim left out) (claim left out), (claim left out) and has (claim left out).',
  );
  expect(ownWords('Unsafe refunds have an effect.')).toBe('Unsafe refunds have an effect.');
});

describe('examples from the AI', () => {
  const ready = async (intent?: string) => {
    const app = await open(undefined, intent);
    app.answers({
      points: [
        point('Extra', ['src/a.ts'], { kind: 'extra', worry: 'Secret worry, not safe' }),
        point('Asked', ['src/b ü.ts', 'src/c.ts']),
      ],
    });
    const points = app.aiPoints((await app.draft('points')).data);
    expect(points[0]?.worry).toBe('Secret worry, not (claim left out)');
    return { ...app, points };
  };

  it('need to know what was wanted, and points to stand under', async () => {
    const without = await open(undefined, '');
    expect((await without.draft('examples')).data.error).toBe('Write what you asked for first.');
    const { draft } = await open();
    expect((await draft('examples')).data.error).toBe('Let the AI read the change first.');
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
      // The one who tries the doubts. It may only write that kind, and never the same case again.
      { examples: [example('Twice in a month', { case: 'once' }), example('Used 100')] },
      {
        answers: [
          { id: 'c1', expected: '300' },
          { id: 'c2', expected: 0 },
          { id: 'c4', expected: 'refused' },
        ],
      },
    );
    const { status, data } = await draft('examples');
    expect(status).toBe(200);
    expect(asked).toHaveLength(3);
    // The checker must look for itself, and the blind one must not see what the code does.
    expect(asked[0]?.prompt).not.toContain('Secret worry');
    expect(asked[0]?.prompt).toContain('export const NEAR = 1;');
    expect(asked[1]?.prompt).toContain('Doubt: Secret worry');
    // It can only be about what the person wrote.
    expect(JSON.stringify(asked[0]?.schema)).toContain(
      '"enum":["Charge for use, not per seat.","Nothing else should change."]',
    );
    expect(asked[2]?.prompt).toContain('c2: Month two');
    for (const word of ['300', 'src/', 'export', 'Refund'])
      expect(asked[2]?.prompt).not.toContain(word);

    const [used, two, refund, text, doubt, ...none] = data.review.examples ?? [];
    expect(none).toEqual([]);
    expect(doubt).toMatchObject({ given: 'Twice in a month', case: 'doubt' });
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
    expect(data.standing).toMatchObject({ passed: 0, failed: 0, notTried: 5 });
    const leftOut = ['1 example was left out: not about a sentence you wrote.'];
    expect(data.review.leftOut).toEqual(leftOut);
    expect(data.review.log.at(-1)?.detail).toContain(leftOut[0]);
  });

  it('are left out when an error could pass for a value', async () => {
    const { answers, draft } = await ready();
    const refusal = 'export default ({ attempt }) => attempt(() => pay());';
    answers(
      {
        examples: [
          example('Good'),
          example('Refusal', { script: refusal, sameAsBefore: true }),
          example('No old value', { script: refusal }),
          example('Catch', {
            script: 'export default () => { try { pay(); } catch {} return 0; };',
          }),
          example('Then', { script: 'export default () => pay().then(() => 1, () => 0);' }),
          example('Endless', { script: `export default () => 1; // ${'x'.repeat(20_000)}` }),
        ],
      },
      { examples: [] },
      { answers: [] },
    );
    const { data } = await draft('examples');
    expect(data.review.examples?.map(({ given }) => given)).toEqual(['Good', 'Refusal']);
    expect(data.review.leftOut).toEqual([
      '3 examples were left out: the script could take an error for a result.',
      '1 example was left out: the script was too long to run.',
    ]);
  });

  it('are written for the points that have none, and for one point where nothing gave a result', async () => {
    const { answers, draft, call, reviewId, project, points } = await ready();
    const none = [{ examples: [] }, { answers: [] }];
    answers({ examples: [example('Fails'), example('Not run')] }, ...none);
    const { review, version } = (await draft('examples')).data;
    const [fails] = review.examples ?? [];
    const run = { exampleId: fails!.id, side: 'head' as const, version, sha: '', at: '', ms: 1 };
    await project.saveReview({ ...review, runs: [{ ...run, actual: 1, output: '' }] });

    // The whole change again: only the point without examples is asked about.
    const asked = answers({ examples: [example('Other')] }, ...none);
    const all = (await draft('examples')).data;
    expect(asked[0]?.prompt).toContain('- p1: Asked');
    expect(asked[0]?.prompt).not.toContain(': Extra');
    expect(all.review.examples?.map((e) => [e.given, e.pointId])).toEqual([
      ['Fails', points[0]?.id],
      ['Not run', points[0]?.id],
      ['Other', points[1]?.id],
    ]);
    expect((await draft('examples')).data.error).toBe('Every point has examples already.');

    answers({ examples: [example('Fresh')] }, ...none);
    const body = { reviewId, pointId: points[0]?.id };
    const one = (await call<ReviewState>('POST', '/ai/examples', body)).data;
    expect(one.review.examples?.map(({ given }) => given)).toEqual(['Fails', 'Other', 'Fresh']);
    expect((await call('POST', '/ai/examples', { reviewId, pointId: 'gone' })).status).toBe(400);
  });

  it('do not replace one the person corrected, not even with new points', async () => {
    const { answers, draft, call, reviewId } = await ready();
    answers({ examples: [example('First'), example('Second')] }, { examples: [] }, { answers: [] });
    const [first] = (await draft('examples')).data.review.examples ?? [];
    await call('PATCH', `/reviews/${reviewId}/examples/${first?.id}`, { expected: 0 });
    const asked = answers({ examples: [example('Third')] }, { answers: [] });
    const { data } = await draft('examples');
    expect(asked[0]?.prompt).toContain('- First');
    expect(data.review.examples?.map((e) => [e.given, e.expected])).toEqual([
      ['First', 0],
      ['Second', 300],
      ['Third', 300],
    ]);
    answers({ points: [point('Fresh', ['src/a.ts', 'src/b ü.ts', 'src/c.ts'])] });
    const after = (await draft('points')).data;
    expect(after.review.examples).toMatchObject([
      { id: first?.id, expected: 0, by: 'person', pointId: after.review.points?.[0]?.id },
    ]);
  });

  it('keep one that failed, with its result, through new examples and new points', async () => {
    const { answers, draft, call, reviewId, project } = await ready();
    answers(
      { examples: [example('Fails'), example('Not run')] },
      { examples: [] },
      { answers: [] },
    );
    const { review, version } = (await draft('examples')).data;
    const [fails] = review.examples ?? [];
    const run = { exampleId: fails!.id, side: 'head' as const, version, sha: '', at: '', ms: 1 };
    await project.saveReview({ ...review, runs: [{ ...run, actual: 1, output: '' }] });

    answers({ examples: [example('Fresh')] }, { answers: [] });
    const again = (await draft('examples')).data;
    expect(again.review.examples?.map(({ given }) => given)).toEqual(['Fails', 'Not run', 'Fresh']);
    expect(again.standing).toMatchObject({ failed: 1, notTried: 2 });

    answers({ points: [point('New words', ['src/a.ts', 'src/b ü.ts', 'src/c.ts'])] });
    const after = (await draft('points')).data;
    expect(after.review.examples?.map(({ given }) => given)).toEqual(['Fails']);
    expect(after.standing).toMatchObject({ failed: 1 });
    const { markdown } = (await call<{ markdown: string }>('GET', `/reviews/${reviewId}/record`))
      .data;
    expect(markdown).toContain('1 failed');
  });

  it('are not saved when the second AI fails', async () => {
    const { answers, draft, state, reviewId } = await ready();
    answers({ examples: [example('First')] }, { examples: [] }, () =>
      Promise.reject(new Error('Limit reached')),
    );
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
