import { readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMPTY, ROOT_ID, WORKTREE, fileId, type ExplainResult } from '@p32/core';
import { commitAll, git, makeRepo, openApp, tempFolder, writeIn } from '../test-folder.ts';

describe('a call', () => {
  const turn = (extra: object) => ({ text: 'do it', history: [], commands: [], ...extra });

  it('opens a box that is only on the reviewed branch, or that the person added', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'a.ts', 'a\n');
    commitAll(root);
    git(root, 'checkout', '-q', '-b', 'topic');
    writeIn(root, 'new.ts', 'n\n');
    commitAll(root);
    git(root, 'checkout', '-q', 'main');
    const { start, call, fakeAi, events } = await openApp(root);
    const reviewId = (await start('main', 'topic')).data.review.id;

    fakeAi('Here.\n@open new.ts');
    expect(await events('/ai/call', turn({ reviewId }))).toContainEqual({
      type: 'action',
      commandId: '',
      boxId: fileId('new.ts'),
    });

    const { data: overlay } = await call<object>('GET', '/overlay');
    const goal = { id: 'goal:1', floor: 'business', kind: 'goal', parentId: null, title: 'Sell' };
    const goals = [{ ...goal, summary: '', path: '', fileCount: 0, lineCount: 0 }];
    expect((await call('PUT', '/overlay', { ...overlay, goals })).status).toBe(200);
    fakeAi('Here.\n@open goal:1');
    expect(await events('/ai/call', turn({}))).toContainEqual({
      type: 'action',
      commandId: '',
      boxId: 'goal:1',
    });
  });

  it('never passes on a step that only the person may take', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    const { fakeAi, events } = await openApp(root);
    const commands = [
      { id: 'next-file', title: 'Next file' },
      ...['approve', 'reject', 'reopen', 'delete-r-1', 'review:Delete', 'remove-note'].map(
        (id) => ({ id, title: id }),
      ),
      { id: 'finish', title: 'Finish', danger: true },
    ];
    for (const { id } of commands) {
      fakeAi(`Sure.\n@do ${id}`);
      const action = (await events('/ai/call', turn({ commands }))).find(
        (e) => e.type === 'action',
      );
      expect(action, id).toMatchObject({ commandId: id === 'next-file' ? id : '' });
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
    fakeAi('ok');
    const ask = { boxId: ROOT_ID, mode: 'explain', reviewId };
    expect((await call('POST', '/ai/explain', ask)).status).toBe(200);
    expect((await call('POST', '/ai/brief', { reviewId })).status).toBe(200);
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
    await call('POST', '/ai/brief', { reviewId: data.review.id });
    expect(asked[0]?.prompt).toContain('+BRAND NEW');
    expect(asked[0]?.prompt).toContain('rename from b.ts');
  });

  it('are saved per model', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    const { call, fakeAi } = await openApp(root);
    fakeAi('ok');
    const ask = (model: string) =>
      call<ExplainResult>('POST', '/ai/explain', { boxId: ROOT_ID, mode: 'explain', model });
    expect((await ask('haiku')).data).toMatchObject({ model: 'haiku', cached: false });
    expect((await ask('opus')).data).toMatchObject({ model: 'opus', cached: false });
    expect((await ask('haiku')).data).toMatchObject({ model: 'haiku', cached: true });
  });

  it('put a drift check in the readable record too', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    const { start, call, fakeAi } = await openApp(root);
    const { data } = await start(EMPTY, WORKTREE, 'Add a');
    fakeAi('', { summary: 'ok', findings: [] });
    expect((await call('POST', '/ai/drift', { reviewId: data.review.id })).status).toBe(200);
    expect(readFileSync(join(root, data.recordPath), 'utf8')).toContain('drift check');
  });
});
