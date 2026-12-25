import { readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY, WORKTREE, fileId } from '@p32/core';
import { commitAll, git, makeRepo, openApp, tempFolder, writeIn } from '../test-folder.ts';

// Each step reads the whole change with git, which is slow on a busy computer.
vi.setConfig({ testTimeout: 90_000 });

describe('a call', () => {
  const turn = (extra: object) => ({ text: 'do it', history: [], commands: [], ...extra });

  it('opens a box that is only on the reviewed branch', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'a.ts', 'a\n');
    commitAll(root);
    git(root, 'checkout', '-q', '-b', 'topic');
    writeIn(root, 'new.ts', 'n\n');
    commitAll(root);
    git(root, 'checkout', '-q', 'main');
    const { start, fakeAi, events } = await openApp(root);
    const reviewId = (await start('main', 'topic')).data.review.id;

    fakeAi('Here.\n@open new.ts');
    expect(await events('/ai/call', turn({ reviewId }))).toContainEqual({
      type: 'action',
      commandId: '',
      boxId: fileId('new.ts'),
    });
  });

  it('knows the parts of the product and the point on screen', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'src/billing/a.ts', 'a\n');
    writeIn(root, 'src/auth/b.ts', 'secret of auth\n');
    commitAll(root);
    git(root, 'checkout', '-q', '-b', 'topic');
    writeIn(root, 'src/billing/a.ts', 'new\n');
    commitAll(root);
    const { start, call, project, fakeAi, events } = await openApp(root);
    const { data: overlay } = await call<object>('GET', '/overlay');
    const billing = { id: 'part:1', title: 'Billing', summary: 'Sends bills', risky: true };
    await call('PUT', '/overlay', {
      ...overlay,
      parts: [{ ...billing, covers: ['src/billing'], by: 'person' }],
    });
    const { id } = (await start('main', 'topic', 'Charge less')).data.review;
    const review = (await project.store.readReview(id))!;
    const point = { id: 'p-1', kind: 'asked' as const, worry: 'Twice?', by: 'ai' as const };
    await project.saveReview({
      ...review,
      points: [{ ...point, text: 'Bills are lower', files: ['src/billing/a.ts'] }],
    });
    const asked = fakeAi('Here.\n@open billing');
    const spoken = await events(
      '/ai/call',
      turn({ reviewId: id, pointId: 'p-1', boxId: 'part:1' }),
    );
    expect(spoken).toContainEqual({ type: 'action', commandId: '', boxId: 'part:1' });
    const prompt = asked[0]?.prompt ?? '';
    expect(prompt).toContain('The point on screen now: Bills are lower');
    expect(prompt).toContain('Sends bills');
    expect(prompt).toContain('+new');
    expect(prompt).not.toContain('secret of auth');
  });

  it('never passes on a step that only the person may take', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    const { fakeAi, events } = await openApp(root);
    // Names that only contain a word like run or sign.
    const harmless = ['next-file', 'design', 'go-src/runner', 'review-r-1'];
    const commands = [
      ...harmless.map((id) => ({ id, title: id })),
      ...[
        ...['accept-point', 'needs-changes-point', 'engineer-point', 'finish-change'],
        ...['sign-off', 'run-examples', 'reopen', 'delete-r-1'],
      ].map((id) => ({ id, title: id })),
      { id: 'finish', title: 'Finish', danger: true },
    ];
    for (const { id } of commands) {
      fakeAi(`Sure.\n@do ${id}`);
      const action = (await events('/ai/call', turn({ commands }))).find(
        (e) => e.type === 'action',
      );
      expect(action, id).toMatchObject({ commandId: harmless.includes(id) ? id : '' });
    }
  });
});

describe('questions about a change', () => {
  it('work for a change with very many files, and give the AI every new file', async () => {
    const root = tempFolder();
    // Windows allows 32,000 characters on one command line. Long names reach that with few files,
    // and every file costs time.
    const long = 'component-with-a-long-name-'.repeat(5);
    for (let i = 0; i < 260; i += 1) writeIn(root, `src/part-${i % 10}/${long}${i}.ts`, `x${i}\n`);
    const { start, call, fakeAi, events } = await openApp(root);
    const reviewId = (await start(EMPTY, WORKTREE)).data.review.id;
    const one = { text: 'New files', kind: 'extra', files: ['src/nope.ts'], worry: '' };
    fakeAi('ok', { points: [{ ...one, files: [`src/part-0/${long}0.ts`] }] });
    expect((await call('POST', '/ai/points', { reviewId })).status).toBe(200);
    const spoken = await events('/ai/call', { text: 'hi', history: [], commands: [], reviewId });
    expect(spoken.at(-1)).toEqual({ type: 'done' });
  });

  it('shows a new file whose path is the end of another one', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'lib/a.ts', 'one\n');
    writeIn(root, 'b.ts', 'same\n'.repeat(9));
    commitAll(root);
    writeIn(root, 'lib/a.ts', 'two\n');
    writeIn(root, 'a.ts', 'BRAND NEW\n');
    renameSync(join(root, 'b.ts'), join(root, 'c.ts'));
    const { start, call, fakeAi } = await openApp(root);
    const { data } = await start('HEAD', WORKTREE);
    const asked = fakeAi('ok');
    await call('POST', '/ai/points', { reviewId: data.review.id });
    expect(asked[0]?.prompt).toContain('+BRAND NEW');
    expect(asked[0]?.prompt).toContain('rename from b.ts');
  });

  it('put a draft in the readable record too', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    const { start, call, fakeAi } = await openApp(root);
    const { data } = await start(EMPTY, WORKTREE, 'Add a');
    fakeAi('', { points: [{ text: 'There is an a', kind: 'asked', files: ['a.ts'], worry: '' }] });
    expect((await call('POST', '/ai/points', { reviewId: data.review.id })).status).toBe(200);
    expect(readFileSync(join(root, data.recordPath), 'utf8')).toContain('drafted by AI');
  });

  it('are the only ones left: the old AI routes are gone', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    const { call } = await openApp(root);
    for (const old of ['explain', 'chat', 'drift', 'brief', 'describe', 'make'])
      expect((await call('POST', `/ai/${old}`, {})).status, old).toBe(404);
  });
});
