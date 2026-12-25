import { describe, expect, it } from 'vitest';
import {
  WORKTREE,
  type ChangePoint,
  type Example,
  type PointEvidence,
  type ReviewState,
  type ReviewSummary,
} from '@p32/core';
import { stampOf } from './project.ts';
import {
  commitAll,
  git,
  makeRepo,
  openApp,
  pointOn,
  tempFolder,
  writeIn,
  type Answer,
} from './test-folder.ts';

const point = (id: string, files: string[]): ChangePoint => ({ ...pointOn(...files), id });
const example = (id: string, pointId: string): Example => ({
  id,
  pointId,
  sentence: '',
  case: 'once',
  given: 'one use',
  measure: 'cents',
  expected: 0,
  sameAsBefore: false,
  script: '',
  by: 'ai',
  at: '',
});

/** A repo with a new version on `topic`, and a review of it with the given points. */
async function reviewed(points: ChangePoint[] = [], examples: Example[] = []) {
  const root = tempFolder();
  makeRepo(root);
  for (const path of ['pay/a.ts', 'b.ts', 'c.ts']) writeIn(root, path, 'export const v = 1;\n');
  commitAll(root);
  git(root, 'checkout', '-q', '-b', 'topic');
  for (const path of ['pay/a.ts', 'b.ts', 'c.ts']) writeIn(root, path, 'export const v = 2;\n');
  commitAll(root);
  const app = await openApp(root);
  const { data } = await app.start('main', 'topic');
  const id = data.review.id;
  const review = (await app.project.store.readReview(id))!;
  await app.project.saveReview({ ...review, points, examples });

  const at = `/reviews/${id}`;
  const look = (pointId: string) => app.call<PointEvidence>('GET', `${at}/points/${pointId}`);
  const patch = (path: string) => app.call('GET', `${at}/patch?path=${encodeURIComponent(path)}`);
  const decide = (
    pointId: string,
    evidence: string | undefined,
    verdict: string | null = 'accepted',
    note = '',
  ) => app.call<Answer>('PUT', `${at}/points/${pointId}/decision`, { verdict, note, evidence });
  /** Looks, then accepts. */
  const accept = async (pointId: string, note = '') =>
    decide(pointId, (await look(pointId)).data.evidence, 'accepted', note);
  const run = async (exampleId: string, actual: number) => {
    const { version } = (await app.state(id)).data;
    const saved = (await app.project.store.readReview(id))!;
    const one = { exampleId, side: 'head' as const, version, sha: '', at: '', ms: 1, output: '' };
    return app.project.saveReview({ ...saved, runs: [...(saved.runs ?? []), { ...one, actual }] });
  };
  const commit = (path: string, text: string) => {
    writeIn(root, path, text);
    commitAll(root);
    app.project.refresh();
  };
  return { root, ...app, id, at, look, patch, decide, accept, run, commit };
}

describe('starting without AI', () => {
  it('gives one point for all files, and does nothing the second time', async () => {
    const { call, start } = await reviewed();
    const { data } = await start('main', 'topic');
    expect(data.review).not.toHaveProperty('points');
    const first = await call<ReviewState>('POST', `/reviews/${data.review.id}/points`);
    expect(first.data.review.points).toMatchObject([
      { id: 'rest', files: ['b.ts', 'c.ts', 'pay/a.ts'] },
    ]);
    const second = await call<ReviewState>('POST', `/reviews/${data.review.id}/points`);
    expect(second.data.review.log).toEqual(first.data.review.log);
  });
});

describe('a decision', () => {
  it('needs the point to be looked at, and the evidence it shows', async () => {
    const { look, decide, state, id } = await reviewed([point('p', ['b.ts'])]);
    const { evidence } = (await state(id)).data;
    // The page knows the hash from the state. Only the GET counts as looking.
    expect((await decide('p', evidence['p'])).status).toBe(409);
    expect((await look('p')).data.evidence).toBe(evidence['p']);
    expect((await decide('p', 'made up')).status).toBe(409);
    expect((await decide('p', undefined)).status).toBe(409);
    const accepted = await decide('p', evidence['p']);
    expect(accepted.data.standing).toMatchObject({ accepted: 1, open: ['rest'], canSign: false });
    expect((await decide('p', undefined, null)).data.standing.accepted).toBe(0);
    expect((await decide('gone', 'x')).status).toBe(404);
  });

  it('on files in no point needs a reason for an accept, and no clicks on code', async () => {
    const { look, decide } = await reviewed([point('p', ['b.ts'])]);
    const { data } = await look('rest');
    expect(data.point.files).toEqual(['c.ts', 'pay/a.ts']);
    const refused = await decide('rest', data.evidence);
    expect(refused.status).toBe(400);
    expect(refused.data.error).toBe('Nobody described these files. Write why you accept this.');
    expect((await decide('rest', data.evidence, 'sent back')).status).toBe(200);
    const taken = await decide('rest', data.evidence, 'accepted', 'An engineer read them.');
    expect(taken.data.standing.accepted).toBe(1);
  });

  it('is refused after new code, and stops counting after new code', async () => {
    const { look, decide, accept, commit, state, id } = await reviewed([
      point('p', ['b.ts']),
      point('q', ['c.ts']),
    ]);
    await accept('q');
    const { evidence } = (await look('p')).data;
    commit('b.ts', 'export const v = 3;\n');
    expect((await decide('p', evidence)).status).toBe(409);
    // The state already shows the new hash. That is not a look at the new code.
    const now = (await state(id)).data;
    expect((await decide('p', now.evidence['p'])).status).toBe(409);
    expect(now.standing).toMatchObject({ accepted: 1, stale: [] });
    commit('c.ts', 'export const v = 3;\n');
    expect((await state(id)).data.standing).toMatchObject({ accepted: 0, stale: ['q'] });
  });

  it('is kept when two are made at once', async () => {
    const points = ['p', 'q', 'r'].map((id, i) => point(id, [['b.ts', 'c.ts', 'pay/a.ts'][i]!]));
    const { accept, state, id } = await reviewed(points);
    await Promise.all(points.map((item) => accept(item.id)));
    expect((await state(id)).data.standing).toMatchObject({ accepted: 3, canSign: true });
  });

  it('to accept a failed example needs a note, which is in the record', async () => {
    const { run, accept, call, at, commit, state, id } = await reviewed(
      [point('p', ['b.ts'])],
      [example('e', 'p')],
    );
    const failed = await run('e', 300);
    expect(failed.outcomes['e']).toMatchObject({ result: 'failed', expected: 0 });
    expect((await accept('p')).status).toBe(400);
    expect((await accept('p', 'We refund it.')).status).toBe(200);
    const { data } = await call<{ markdown: string }>('GET', `${at}/record`);
    expect(data.markdown).toContain('Note: We refund it.');
    expect(data.markdown).toContain('| one use: cents | 0 | - | 300 | failed | AI guess |');
    expect(data.markdown).toContain('- Code written by: Tester');
    // Another file changed, so nobody knows if the result is still the same.
    commit('c.ts', 'export const v = 3;\n');
    const later = (await state(id)).data;
    expect(later.outcomes['e']?.result).toBe('not tried');
    expect(later.standing.stale).toEqual(['p']);
  });
});

describe('what a person writes', () => {
  it('sets the words and the kind of a point, and the right value of an example', async () => {
    const { call, at, run } = await reviewed([point('p', ['b.ts'])], [example('e', 'p')]);
    const edit = (path: string, body: object) => call<Answer>('PATCH', `${at}/${path}`, body);
    const { data } = await edit('points/p', { text: ' Mine ', label: 'extra' });
    expect(data.review.points?.[0]).toMatchObject({
      text: 'Mine',
      by: 'person',
      label: { kind: 'extra', by: 'Tester' },
    });
    const plain = await edit('points/p', { label: null });
    expect(plain.data.review.points?.[0]).not.toHaveProperty('label');
    expect((await edit('points/p', { text: ' ' })).status).toBe(400);
    expect((await edit('points/rest', { text: 'x' })).status).toBe(404);
    await run('e', 300);
    const fixed = await edit('examples/e', { expected: 300 });
    expect(fixed.data.outcomes['e']).toMatchObject({ result: 'passed', expected: 300 });
    expect(fixed.data.review.examples?.[0]).toMatchObject({ by: 'person' });
  });
});

describe('signing', () => {
  it('needs every point accepted, and freezes what was signed', async () => {
    const { project, close, accept, call, commit, state, look, patch, id, at } = await reviewed([
      point('p', ['b.ts', 'c.ts', 'pay/a.ts']),
    ]);
    const pay = { id: 'part:pay', title: 'Billing', summary: '', covers: ['pay'] };
    const overlay = await project.store.readOverlay();
    await project.store.writeOverlay({
      ...overlay,
      parts: [{ ...pay, risky: true, by: 'person' }],
    });
    const refused = await close(id);
    expect(refused.status).toBe(400);
    expect(refused.data.error).toContain('1 point to decide');
    const { version } = (await state(id)).data;
    const send = (body: object) => call<Answer>('POST', `${at}/approval`, body);
    expect((await send({ verdict: 'rejected', note: ' ', version })).status).toBe(400);

    await accept('p');
    const signed = (await close(id)).data;
    expect(signed.review.approval).toMatchObject({
      version: signed.version,
      madeBy: ['Tester'],
      needsEngineer: ['p'],
    });
    await project.store.writeOverlay(overlay);
    commit('b.ts', 'export const v = 3;\n');
    const later = (await state(id)).data;
    expect(later).toMatchObject({
      version: signed.version,
      evidence: signed.evidence,
      standing: signed.standing,
      needsEngineer: ['p'],
      movedOn: true,
    });
    const saved = await project.store.readReview(id);
    expect((await look('p')).status).toBe(200);
    expect((await patch('b.ts')).status).toBe(200);
    expect(await project.store.readReview(id)).toEqual(saved);
    expect((await call('POST', `${at}/points`)).status).toBe(409);
    // Opened again, it shows the code of today.
    await call('DELETE', `${at}/approval`);
    expect((await state(id)).data.standing).toMatchObject({ stale: ['p'], canSign: false });
  });
});

describe('a signature on a version that is not on screen any more', () => {
  it('is refused, and so is a send back', async () => {
    const { call, accept, commit, state, id, at } = await reviewed([
      point('p', ['b.ts', 'c.ts', 'pay/a.ts']),
    ]);
    const { version } = (await accept('p')).data;
    const send = (verdict: string, seen?: string) =>
      call<Answer>('POST', `${at}/approval`, { verdict, note: 'Fine.', version: seen });
    commit('b.ts', 'export const v = 3;\n');
    await accept('p');
    for (const verdict of ['approved', 'rejected']) {
      expect((await send(verdict, version)).status).toBe(409);
      expect((await send(verdict)).status).toBe(400);
    }
    expect((await state(id)).data.review.approval).toBeUndefined();
    expect((await send('approved', (await state(id)).data.version)).status).toBe(200);
  });
});

describe('what the person wanted', () => {
  it('reopens every decision when it is rewritten, and both texts are in the log', async () => {
    const { call, accept, close, state, id, at } = await reviewed([
      point('p', ['b.ts', 'c.ts', 'pay/a.ts']),
    ]);
    const write = (intent: string) => call<Answer>('PATCH', at, { intent });
    await write('Charge once.');
    await accept('p');
    expect((await write('Charge once. ')).data.standing.canSign).toBe(true);

    const changed = await write('Charge twice.');
    expect(changed.data.standing).toMatchObject({ stale: ['p'], canSign: false });
    expect(changed.data.review.log.at(-1)).toMatchObject({
      type: 'intent',
      detail: '"Charge once." is now "Charge twice."',
    });
    expect((await close(id)).status).toBe(400);

    await accept('p');
    expect((await close(id)).status).toBe(200);
    expect((await write('Charge never.')).status).toBe(409);
    expect((await state(id)).data.review.intent).toBe('Charge twice.');
  });
});

describe('a decision that no longer counts', () => {
  it('says what changed since: the code, an example, or the request', async () => {
    const { accept, state, id, commit, run, call, at } = await reviewed(
      [point('p', ['b.ts']), point('q', ['c.ts']), point('r', ['pay/a.ts'])],
      [example('e', 'q')],
    );
    for (const pointId of ['p', 'q', 'r']) expect((await accept(pointId)).status).toBe(200);
    expect((await state(id)).data.reopened).toEqual({});
    await run('e', 0);
    expect((await state(id)).data.reopened).toEqual({ q: ['examples'] });
    // A result belongs to one version of the code. After a commit q is as it was when accepted.
    commit('b.ts', 'export const v = 3;\n');
    expect((await state(id)).data.reopened).toEqual({ p: ['code'] });
    await call('PATCH', at, { intent: 'Something else.' });
    expect((await state(id)).data.reopened).toEqual({
      p: ['code', 'request'],
      q: ['request'],
      r: ['request'],
    });
  });
});

describe('a sentence the AI wrote about other code', () => {
  it('is out of date, cannot be accepted, and can still be sent back', async () => {
    const { accept, look, decide, state, id, commit, project } = await reviewed();
    const { fingerprints } = (await state(id)).data;
    const saved = (await project.store.readReview(id))!;
    const now = stampOf(fingerprints);
    await project.saveReview({
      ...saved,
      points: [
        { ...point('p', ['b.ts']), writtenFor: now(['b.ts']) },
        { ...point('q', ['c.ts', 'pay/a.ts']), writtenFor: now(['c.ts', 'pay/a.ts']) },
      ],
    });
    expect((await state(id)).data.outOfDate).toEqual([]);
    commit('b.ts', 'export const v = 3;\n');
    expect((await state(id)).data.outOfDate).toEqual(['p']);
    const refused = await accept('p');
    expect([refused.status, refused.data.error]).toEqual([
      409,
      'The code changed after this was written. Read the new version first.',
    ]);
    expect((await decide('p', (await look('p')).data.evidence, 'sent back')).status).toBe(200);
    expect((await accept('q')).status).toBe(200);
  });
});

describe('existing checks in a change', () => {
  it('are named when they are gone, and an accept of that needs a reason', async () => {
    const root = tempFolder();
    makeRepo(root);
    const two = "it('refuses a stranger', f);\nit('lets the owner in', f);\n";
    writeIn(root, 'a.test.ts', two);
    writeIn(root, 'b.test.ts', "it('adds up', f);\n");
    writeIn(root, 'tests/c.test.ts', "it('stays the same', f);\n");
    commitAll(root);
    git(root, 'checkout', '-q', '-b', 'topic');
    writeIn(root, 'a.test.ts', "it('lets the owner in', f);\n");
    git(root, 'rm', '-q', 'b.test.ts');
    git(root, 'mv', 'tests/c.test.ts', 'tests/d.test.ts');
    commitAll(root);
    const app = await openApp(root);
    const { data } = await app.start('main', 'topic');
    const at = `/reviews/${data.review.id}/points/check`;
    await app.call('POST', `/reviews/${data.review.id}/points`);
    const seen = (await app.call<PointEvidence>('GET', at)).data;
    expect(seen.point).toMatchObject({
      text: 'Existing checks: 1 file deleted, 1 file changed, 1 file only moved.',
      serious: true,
    });
    expect(seen.checks).toEqual([
      { path: 'a.test.ts', change: 'changed', gone: ['refuses a stranger'] },
      { path: 'b.test.ts', change: 'deleted', gone: ['adds up'] },
      { path: 'tests/d.test.ts', change: 'moved', gone: [] },
    ]);
    const decide = (note: string) =>
      app.call<Answer>('PUT', `${at}/decision`, {
        verdict: 'accepted',
        note,
        evidence: seen.evidence,
      });
    expect((await decide('')).data.error).toBe(
      'A check was deleted or changed. Write why you accept this.',
    );
    expect((await decide('Agreed with the team.')).status).toBe(200);
  });
});

describe('what an example should be', () => {
  it('can be set by the person, and put back to the first answer', async () => {
    const { call, at, state, id } = await reviewed([point('p', ['b.ts'])], [example('e', 'p')]);
    const first = (await state(id)).data.review.examples?.[0];
    await call('PATCH', `${at}/examples/e`, { expected: 5 });
    await call('PATCH', `${at}/examples/e`, { expected: 7 });
    const mine = (await state(id)).data.review.examples?.[0];
    expect(mine).toMatchObject({
      expected: 7,
      by: 'person',
      was: { expected: 0, sameAsBefore: false, by: 'ai' },
    });
    const back = await call<ReviewState>('DELETE', `${at}/examples/e/expected`);
    expect(back.data.review.examples?.[0]).toEqual({ ...first, at: expect.any(String) });
  });
});

describe('a file that cannot be read', () => {
  it('says so instead of who imports it', async () => {
    const { look, commit } = await reviewed([point('p', ['b.ts', 'c.ts'])]);
    commit('b.ts', 'export const = ;\n');
    const { files } = (await look('p')).data;
    expect(files[0]).toEqual({
      path: 'b.ts',
      status: 'modified',
      unread: 'This file could not be parsed.',
    });
    expect(files[1]).toMatchObject({ path: 'c.ts', importedBy: [] });
  });
});

describe('a review that came in through git', () => {
  it('is marked, in the list and on its own page', async () => {
    const { call, root, project, state, accept, close, id } = await reviewed([
      point('p', ['b.ts', 'c.ts', 'pay/a.ts']),
    ]);
    await accept('p');
    expect((await close(id)).data.warnings).toEqual([]);
    git(root, 'add', '-f', `.p32/reviews/${id}.json`);
    git(root, 'commit', '-q', '-m', 'a signed review');
    project.refresh();
    const list = (await call<ReviewSummary[]>('GET', '/reviews')).data;
    expect(list[0]).toMatchObject({ id, state: 'approved', fromGit: true });
    expect((await state(id)).data.warnings.join()).toContain('came in through git');
  });
});

describe('the list of reviews', () => {
  it('says where each one stands, and one that cannot be read does not stop it', async () => {
    const { root, start, call, close, accept, id } = await reviewed([
      point('p', ['b.ts', 'c.ts', 'pay/a.ts']),
    ]);
    git(root, 'branch', 'lost');
    const { data } = await start('main', 'lost');
    git(root, 'branch', '-D', 'lost');
    await accept('p');
    const list = async () => {
      const found = (await call<ReviewSummary[]>('GET', '/reviews')).data;
      return new Map(found.map((item) => [item.id, item]));
    };
    const open = await list();
    expect(open.get(id)).toMatchObject({
      state: 'open',
      standing: { accepted: 1 },
      partIds: ['part:pay', 'part:~rest'],
    });
    expect(open.get(data.review.id)?.problem).toContain('lost');
    expect(open.get(data.review.id)).not.toHaveProperty('standing');
    await close(id);
    git(root, 'checkout', '-q', 'main');
    git(root, 'branch', '-D', 'topic');
    expect((await list()).get(id)).toMatchObject({ state: 'approved', standing: { accepted: 1 } });
  });
});

describe('files on disk', () => {
  it('reopen a point when they are saved again', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'one\n');
    const { project, call, start, state } = await openApp(root);
    const { data } = await start('EMPTY', WORKTREE);
    const at = `/reviews/${data.review.id}`;
    await call('POST', `${at}/points`);
    const { evidence } = (await call<PointEvidence>('GET', `${at}/points/rest`)).data;
    const body = { verdict: 'accepted', note: 'Read it.', evidence };
    const decided = await call<Answer>('PUT', `${at}/points/rest/decision`, body);
    expect(decided.data.standing.canSign).toBe(true);
    writeIn(root, 'a.ts', 'two\n');
    project.refresh();
    expect((await state(data.review.id)).data.standing.stale).toEqual(['rest']);
  });
});
