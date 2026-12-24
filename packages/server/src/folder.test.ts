import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EMPTY,
  WORKTREE,
  type MapDiff,
  type ProjectInfo,
  type RefList,
  type ReviewState,
} from '@p32/core';
import { commitAll, git, makeRepo, openApp, settle, tempFolder, writeIn } from './test-folder.ts';

/** Two small files in a folder of their own, and the app on it. */
async function open(prepare: (root: string) => void = () => {}) {
  const root = tempFolder();
  const write = (path: string, text: string) => writeIn(root, path, text);
  write('src/app.ts', "import { price } from './price.ts';\nexport const total = price * 2;\n");
  write('src/price.ts', 'export const price = 5;\n');
  prepare(root);
  const { call } = await openApp(root);
  return { root, write, call };
}

const start = (base: string, head: string) => ({ title: 'Check', intent: '', base, head });

describe('a folder without git', () => {
  it('reviews everything, then only what changed since the approval', async () => {
    const { root, write, call } = await open();
    const info = await call<ProjectInfo>('GET', '/project');
    expect(info.data).toMatchObject({ plainFolder: true });
    expect(info.data.user).not.toBe('');

    const made = await call<ReviewState>('POST', '/reviews', start(EMPTY, WORKTREE));
    expect(made.status).toBe(200);
    const id = made.data.review.id;
    const paths = ['src/app.ts', 'src/price.ts'];
    expect(Object.keys(made.data.fingerprints).sort()).toEqual(paths);

    // The readable copy exists from the start and is not part of any change.
    expect(made.data.recordPath).toBe(`.p32/reviews/${id}.md`);
    expect(readFileSync(join(root, made.data.recordPath), 'utf8')).toContain('State: open');

    await call('PUT', `/reviews/${id}/files`, {
      paths,
      verdict: 'ok',
      fingerprints: made.data.fingerprints,
    });
    const approved = await call<ReviewState>('POST', `/reviews/${id}/approval`, {
      verdict: 'approved',
      note: 'fine',
    });
    expect(approved.status).toBe(200);
    expect(approved.data.movedOn).toBe(false);
    expect(readFileSync(join(root, made.data.recordPath), 'utf8')).toContain('State: approved');

    // Approving saved a snapshot, and the record points at it.
    const refs = await call<RefList>('GET', '/refs');
    expect(refs.data.commits.map((c) => c.subject)).toEqual(['Approved: Check', 'Empty folder']);
    expect(approved.data.review.approval?.headSha).toBe(refs.data.commits[0]?.sha);
    expect(existsSync(join(root, '.git'))).toBe(false);

    // The next review starts from that snapshot and sees only the new edit.
    write('src/price.ts', 'export const price = 6;\n');
    await settle();
    const next = await call<ReviewState>('POST', '/reviews', start('snapshots', WORKTREE));
    expect(Object.keys(next.data.fingerprints)).toEqual(['src/price.ts']);
    const old = await call<ReviewState>('GET', `/reviews/${id}`);
    expect(old.data.movedOn).toBe(true);

    // Saving a snapshot by hand moves the line, but an open review keeps its own start.
    const saved = await call<RefList>('POST', '/snapshots', { note: 'before lunch' });
    expect(saved.data.commits[0]?.subject).toBe('before lunch');
    await settle();
    const same = await call<ReviewState>('GET', `/reviews/${next.data.review.id}`);
    expect(Object.keys(same.data.fingerprints)).toEqual(['src/price.ts']);
  });
});

describe('a git repo', () => {
  it('reviews a whole branch by itself, with every file new', async () => {
    const { call } = await open((root) => {
      makeRepo(root);
      commitAll(root, 'first');
    });
    const made = await call<ReviewState>('POST', '/reviews', start(EMPTY, 'main'));
    expect(made.status).toBe(200);
    expect(made.data.progress.total).toBe(2);
    const diff = await call<MapDiff>('GET', `/reviews/${made.data.review.id}/diff`);
    expect(diff.data.files.map((f) => f.status)).toEqual(['added', 'added']);
    const refused = await call('POST', '/snapshots', {});
    expect(refused.status).toBe(400);
  });

  it('reviews the files of a repo that has no commit yet', async () => {
    const { call } = await open((root) => void git(root, 'init', '-q', '-b', 'main'));
    const made = await call<ReviewState>('POST', '/reviews', start(EMPTY, WORKTREE));
    expect(made.status).toBe(200);
    expect(made.data.progress.total).toBe(2);
  });
});
