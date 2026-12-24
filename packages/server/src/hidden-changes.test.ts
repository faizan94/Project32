import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMPTY, WORKTREE, type FilePatch, type MapDiff, type ReviewState } from '@p32/core';
import {
  commitAll,
  git,
  makeRepo,
  openApp,
  pointOn,
  settle,
  tempFolder,
  writeIn,
} from './test-folder.ts';

// Ways a change could be there without the person being told.

function repoWith(files: Record<string, string>): string {
  const root = tempFolder();
  makeRepo(root);
  for (const [path, text] of Object.entries(files)) writeIn(root, path, text);
  commitAll(root);
  return root;
}

const paths = (state: ReviewState): string[] => Object.keys(state.fingerprints);

describe('a base that moves', () => {
  /** A review of two files on disk, one of which is committed to the base branch meanwhile. */
  async function halfCommitted() {
    const root = repoWith({ 'a.ts': '1\n', 'b.ts': '1\n' });
    const from = git(root, 'rev-parse', 'HEAD');
    writeIn(root, 'a.ts', '2\n');
    writeIn(root, 'b.ts', 'UNSEEN\n');
    const app = await openApp(root);
    const { data } = await app.start('main', WORKTREE);
    const id = data.review.id;
    git(root, 'commit', '-q', '-m', 'half', 'b.ts');
    const to = git(root, 'rev-parse', 'HEAD');
    await settle();
    const choose = (sha: string) =>
      app.call<ReviewState & { error?: string }>('POST', `/reviews/${id}/base`, { sha });
    return { root, ...app, id, from, to, choose };
  }

  it('drops no file and takes no approval until the person chose', async () => {
    const { id, from, to, state, okAll, close } = await halfCommitted();
    const moved = await state(id);
    expect(moved.data.baseMoved).toEqual({ from, to });
    expect(paths(moved.data)).toEqual(['a.ts', 'b.ts']);
    const settled = await okAll(moved.data);
    expect(settled.data.standing).toMatchObject({ accepted: 1, canSign: true });
    const refused = await close(id);
    expect(refused.status).toBe(400);
    expect(refused.data.error).toContain('The base moved');
  });

  it('follows the branch when asked, and the record names what left and the exact commits', async () => {
    const { root, project, id, from, to, state, okAll, choose, close, call } =
      await halfCommitted();
    expect((await choose('0'.repeat(40))).status).toBe(409);
    const review = (await project.store.readReview(id))!;
    await project.saveReview({ ...review, points: [pointOn('a.ts'), pointOn('b.ts')] });
    await okAll((await state(id)).data);
    const accepted = await choose(to);
    expect(accepted.data.baseMoved).toBeUndefined();
    expect(paths(accepted.data)).toEqual(['a.ts']);
    // The decision on a.ts still holds, because nothing in it changed.
    expect(accepted.data.standing).toMatchObject({ total: 1, canSign: true });
    const closed = await close(id);
    expect(closed.data.review.approval?.baseSha).toBe(to);
    const record = readFileSync(join(root, closed.data.recordPath), 'utf8');
    expect(record).toContain(`- Base commit: ${to}`);
    expect(record).toContain(`- Head commit: ${to} plus uncommitted files`);
    expect(record).toContain(`moved from ${from} to ${to}. Files no longer in this review: b.ts`);
    // Reopening shows what was decided on, even when the base has moved again.
    git(root, 'commit', '-q', '-a', '-m', 'rest');
    const again = await call<ReviewState>('DELETE', `/reviews/${id}/approval`);
    expect(paths(again.data)).toEqual(['a.ts']);
    expect(again.data.baseMoved?.from).toBe(to);
  });

  it('stays with the old commit when asked', async () => {
    const { id, from, okAll, state, choose, close } = await halfCommitted();
    await okAll((await state(id)).data);
    const kept = await choose(from);
    expect(kept.data.baseMoved).toBeUndefined();
    expect(paths(kept.data)).toEqual(['a.ts', 'b.ts']);
    expect((await close(id)).data.review.approval?.baseSha).toBe(from);
  });

  it('is noticed when the base branch takes in part of a branch', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    git(root, 'checkout', '-q', '-b', 'feat');
    writeIn(root, 'b.ts', 'UNSEEN\n');
    commitAll(root);
    const part = git(root, 'rev-parse', 'HEAD');
    writeIn(root, 'a.ts', '2\n');
    commitAll(root);
    const { start, state } = await openApp(root);
    const { data } = await start('main', 'feat');
    git(root, 'branch', '-f', 'main', part);
    await settle();
    const moved = await state(data.review.id);
    expect(paths(moved.data)).toEqual(['a.ts', 'b.ts']);
    expect(moved.data.baseMoved?.to).toBe(part);
  });

  it('is not reported when the base branch only grows or is gone', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    git(root, 'checkout', '-q', '-b', 'feat');
    writeIn(root, 'a.ts', '2\n');
    commitAll(root);
    git(root, 'checkout', '-q', 'main');
    writeIn(root, 'c.ts', '1\n');
    commitAll(root);
    const { start, state } = await openApp(root);
    const { data } = await start('main', 'feat');
    git(root, 'commit', '-q', '--allow-empty', '-m', 'more');
    await settle();
    expect((await state(data.review.id)).data.baseMoved).toBeUndefined();
    git(root, 'checkout', '-q', 'feat');
    git(root, 'branch', '-D', 'main');
    await settle();
    const gone = await state(data.review.id);
    expect(gone.data.baseMoved).toBeUndefined();
    expect(paths(gone.data)).toEqual(['a.ts']);
  });
});

describe('text that does not show the change', () => {
  const patchOf = async (root: string, path: string): Promise<FilePatch> => {
    const { call, start } = await openApp(root);
    const { id } = (await start('HEAD', WORKTREE)).data.review;
    return (await call<FilePatch>('GET', `/reviews/${id}/patch?path=${path}`)).data;
  };

  it('is never called a line ending change when the file is not UTF-8', async () => {
    const root = repoWith({ 'b.ts': '1\n' });
    writeFileSync(join(root, 'a.ts'), Buffer.from('const role = "\xe9";\n', 'latin1'));
    commitAll(root);
    writeFileSync(join(root, 'a.ts'), Buffer.from('const role = "\xe8";\n', 'latin1'));
    const patch = await patchOf(root, 'a.ts');
    expect(patch.before).toBe(patch.after);
    expect(patch.inexact).toBe(true);
    expect(patch.note).toContain('not valid UTF-8');
    expect(patch.note).not.toContain('line endings');
  });

  it('is shown when .gitattributes calls a text file binary, but a real binary is not', async () => {
    const root = repoWith({ 'a.ts': 'one\n', 'b.png': 'x\0y' });
    writeIn(root, 'a.ts', 'EVIL\n');
    writeIn(root, 'b.png', 'x\0z');
    writeIn(root, '.gitattributes', '*.ts binary\n');
    const text = await patchOf(root, 'a.ts');
    expect(text).toMatchObject({ binary: false, before: 'one\n', after: 'EVIL\n' });
    expect(text.note).toContain('treat this file as binary');
    expect(await patchOf(root, 'b.png')).toMatchObject({ binary: true, before: '', after: '' });
  });
});

describe('files git keeps quiet about', () => {
  it('lists real code under .p32', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    writeIn(root, '.p32/evil.ts', 'x\n');
    const { start, state } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    expect(paths(data)).toEqual(['.p32/evil.ts']);
    // Also after this tool saved its own files there.
    await settle();
    expect(paths((await state(data.review.id)).data)).toEqual(['.p32/evil.ts']);

    const plain = tempFolder();
    writeIn(plain, '.p32/evil.ts', 'x\n');
    const app = await openApp(plain);
    expect(paths((await app.start(EMPTY, WORKTREE)).data)).toEqual(['.p32/evil.ts']);
  });

  it('lists edits in files git was told not to look at, as soon as they are made', async () => {
    const root = repoWith({ 'a.ts': '1\n', 'b.ts': '1\n', 'c.ts': '1\n', 'd.ts': '1\n' });
    git(root, 'update-index', '--assume-unchanged', 'a.ts');
    git(root, 'update-index', '--skip-worktree', 'b.ts');
    git(root, 'update-index', '--skip-worktree', 'd.ts');
    writeIn(root, 'c.ts', '2\n');
    const { start, state, call } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    expect(paths(data)).toEqual(['c.ts']);
    writeIn(root, 'a.ts', 'EVIL\n');
    writeIn(root, 'b.ts', 'EVIL\n');
    rmSync(join(root, 'd.ts'));
    await settle();
    expect(paths((await state(data.review.id)).data)).toEqual(['a.ts', 'b.ts', 'c.ts', 'd.ts']);
    expect(git(root, 'ls-files', '-v')).toBe('h a.ts\nS b.ts\nH c.ts\nS d.ts');
    expect((await call('GET', '/project')).data).toMatchObject({ dirty: true });
  });

  it('does not call the files a sparse checkout leaves out deleted', async () => {
    const root = repoWith({ 'in/a.ts': '1\n', 'out/b.ts': '1\n' });
    git(root, 'sparse-checkout', 'set', 'in');
    writeIn(root, 'in/a.ts', '2\n');
    const { start } = await openApp(root);
    expect(paths((await start('main', WORKTREE)).data)).toEqual(['in/a.ts']);
    // Put there by hand, so it is no longer left out.
    writeIn(root, 'out/b.ts', 'EVIL\n');
    await settle();
    expect(paths((await start('main', WORKTREE)).data)).toEqual(['in/a.ts', 'out/b.ts']);
  });

  it.runIf(process.platform === 'win32')('lists a rename in upper and lower case', async () => {
    const root = repoWith({ 'File.ts': 'x\n', 'Dir/x.ts': 'y\n', 'same.ts': 'z\n' });
    const { start, state, call } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    renameSync(join(root, 'File.ts'), join(root, 'file.ts'));
    renameSync(join(root, 'Dir'), join(root, 'dir'));
    await settle();
    expect(paths((await state(data.review.id)).data)).toEqual(['dir/x.ts', 'file.ts']);
    const diff = await call<MapDiff>('GET', `/reviews/${data.review.id}/diff`);
    expect(diff.data.files.map((file) => `${file.oldPath} > ${file.path}`)).toEqual([
      'Dir/x.ts > dir/x.ts',
      'File.ts > file.ts',
    ]);
  });

  it.runIf(process.platform === 'win32')(
    'does not invent a rename when two spellings of a folder are tracked',
    async () => {
      const root = repoWith({ 'Src/a.ts': 'x\n' });
      const id = git(root, 'rev-parse', 'HEAD:Src/a.ts');
      git(root, 'update-index', '--add', '--cacheinfo', `100644,${id},src/b.ts`);
      git(root, 'commit', '-q', '-m', 'mixed');
      git(root, 'checkout', '-q', '--', '.');
      const { start } = await openApp(root);
      expect(paths((await start('main', WORKTREE)).data)).toEqual([]);
    },
  );

  it('warns about a repo inside a repo', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    writeIn(root, 'lib/l.ts', 'x\n');
    makeRepo(join(root, 'lib'));
    const { start } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    expect(paths(data)).toEqual([]);
    expect(data.warnings.join()).toContain('git repos of their own: lib');
  });

  it('keeps two names apart that are not valid UTF-8', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    const blob = (text: string) =>
      execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: root, input: text })
        .toString()
        .trim();
    const entry = (text: string, byte: number) =>
      Buffer.concat([
        Buffer.from(`100644 blob ${blob(text)}\t`),
        Buffer.from([byte]),
        Buffer.from('.ts\0'),
      ]);
    const tree = execFileSync('git', ['mktree', '-z'], {
      cwd: root,
      input: Buffer.concat([entry('one\n', 0xe8), entry('EVIL\n', 0xe9)]),
    });
    const commit = git(root, 'commit-tree', '-p', 'HEAD', '-m', 'x', tree.toString().trim());
    git(root, 'branch', 'odd', commit);
    const { start, call, okAll } = await openApp(root);
    const { data } = await start('main', 'odd');
    expect(paths(data)).toEqual(['<E8>.ts', '<E9>.ts', 'a.ts']);
    const url = `/reviews/${data.review.id}/patch?path=${encodeURIComponent('<E9>.ts')}`;
    expect((await call<FilePatch>('GET', url)).data.after).toBe('EVIL\n');
    expect((await okAll(data)).data.standing.canSign).toBe(true);
  });

  it('shows the commit itself, not what a local "git replace" puts in its place', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    git(root, 'checkout', '-q', '-b', 'nice');
    writeIn(root, 'a.ts', 'nice\n');
    commitAll(root);
    git(root, 'checkout', '-q', '-b', 'bad', 'main');
    writeIn(root, 'a.ts', 'EVIL\n');
    commitAll(root);
    git(root, 'replace', 'bad', 'nice');
    const { call, start } = await openApp(root);
    const { id } = (await start('main', 'bad')).data.review;
    const { data } = await call<FilePatch>('GET', `/reviews/${id}/patch?path=a.ts`);
    expect(data.after).toBe('EVIL\n');
  });
});

describe('what cannot be read', () => {
  it('lists files with a very long path', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    const deep = `${Array(6).fill('d'.repeat(40)).join('/')}/evil.ts`;
    writeIn(root, deep, 'x\n');
    const { start, okAll, close } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    expect(paths(data)).toEqual([deep]);
    await okAll(data);
    expect((await close(data.review.id)).status).toBe(200);
  });

  it.runIf(process.platform === 'win32')(
    'lists a folder without access and blocks the approval, in a repo and a plain folder',
    async () => {
      const files = { 'a.ts': '1\n', 'priv/known.ts': '1\n' };
      const plain = tempFolder();
      for (const [path, text] of Object.entries(files)) writeIn(plain, path, text);
      const user = process.env.USERNAME ?? '';
      for (const [root, base] of [
        [repoWith(files), 'main'],
        [plain, EMPTY],
      ] as const) {
        writeIn(root, 'a.ts', '2\n');
        writeIn(root, 'priv/evil.ts', 'x\n');
        const priv = join(root, 'priv');
        execFileSync('icacls', [priv, '/deny', `${user}:(RD)`]);
        try {
          const { start, okAll, call, close } = await openApp(root);
          const { data } = await start(base, WORKTREE);
          expect(paths(data)).toContain('priv');
          const { data: diff } = await call<MapDiff>('GET', `/reviews/${data.review.id}/diff`);
          expect(diff.files.map((file) => file.status)).not.toContain('removed');
          expect((await okAll(data)).status).toBe(409);
          expect((await close(data.review.id)).data.error).toContain('priv');
          const patch = await call<FilePatch>('GET', `/reviews/${data.review.id}/patch?path=priv`);
          expect(patch.data).toMatchObject({ locked: true });
        } finally {
          execFileSync('icacls', [priv, '/remove:d', user]);
        }
      }
    },
  );
});

describe('a submodule', () => {
  function withSubmodule() {
    const lib = repoWith({ 'l.ts': '1\n' });
    const root = repoWith({ 'a.ts': '1\n' });
    git(root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'lib');
    git(join(root, 'lib'), 'config', 'user.name', 'Tester');
    git(join(root, 'lib'), 'config', 'user.email', 't@example.test');
    commitAll(root);
    return root;
  }

  it('takes no OK while it has uncommitted changes, and shows a new commit at once', async () => {
    const root = withSubmodule();
    const { start, state, okAll, call } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    const id = data.review.id;
    expect(paths(data)).toEqual([]);
    writeIn(root, 'lib/l.ts', 'E\n');
    await settle();
    const dirty = await state(id);
    expect(paths(dirty.data)).toEqual(['lib']);
    const refused = await okAll(dirty.data);
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.data)).toContain('its own uncommitted changes');
    const patch = await call<FilePatch>('GET', `/reviews/${id}/patch?path=lib`);
    expect(patch.data.locked).toBe(true);
    commitAll(join(root, 'lib'));
    await settle();
    const first = await state(id);
    expect(paths(first.data)).toEqual(['lib']);
    writeIn(root, 'lib/l.ts', 'E2\n');
    commitAll(join(root, 'lib'));
    await settle();
    const second = await state(id);
    expect(second.data.fingerprints.lib).not.toBe(first.data.fingerprints.lib);
    expect((await okAll(second.data)).data.standing.canSign).toBe(true);
  });
});

describe('the record and the requests', () => {
  it('keeps the reading order after closing', async () => {
    const root = repoWith({ 'z.ts': 'export const z = 1;\n' });
    writeIn(root, 'a.ts', "import './z';\n");
    writeIn(root, 'z.ts', 'export const z = 2;\n');
    const { start, okAll, close, call } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    const id = data.review.id;
    const order = async () => {
      const record = await call<{ markdown: string }>('GET', `/reviews/${id}/record`);
      const files = /^- Files: (.*)$/m.exec(record.data.markdown)?.[1] ?? '';
      return [...files.matchAll(/(\S+\.ts) \(/g)].map((match) => match[1]);
    };
    await okAll(data);
    expect(await order()).toEqual(['z.ts', 'a.ts']);
    await close(id);
    writeIn(root, 'a.ts', 'nothing\n');
    await settle();
    expect(await order()).toEqual(['z.ts', 'a.ts']);
  });

  it('takes a decision on a file named __proto__, and keeps it', async () => {
    const root = tempFolder();
    writeIn(root, '__proto__', 'x\n');
    const { start, okAll, state, close } = await openApp(root);
    const { data } = await start(EMPTY, WORKTREE);
    expect((await okAll(data)).data.standing.canSign).toBe(true);
    expect((await state(data.review.id)).data.standing.canSign).toBe(true);
    expect((await close(data.review.id)).data.movedOn).toBe(false);
    expect((await state(data.review.id)).data.movedOn).toBe(false);
  });

  it('refuses very long texts and very big requests', async () => {
    const root = tempFolder();
    mkdirSync(join(root, 'src'));
    const { start, call } = await openApp(root);
    expect((await start(EMPTY, WORKTREE, 'x'.repeat(20_001))).status).toBe(400);
    const big = await call('POST', '/reviews', { intent: 'x'.repeat(9_000_000) });
    expect(big.status).toBe(413);
  });

  it('says why a branch that was merged has nothing to review', async () => {
    const root = repoWith({ 'a.ts': '1\n' });
    git(root, 'checkout', '-q', '-b', 'feat');
    writeIn(root, 'a.ts', '2\n');
    commitAll(root);
    git(root, 'checkout', '-q', 'main');
    git(root, 'merge', '-q', '--no-ff', '-m', 'merge', 'feat');
    const { start } = await openApp(root);
    const { data } = await start('main', 'feat');
    expect(data.warnings.join()).toContain('feat is already part of main');
  });
});
