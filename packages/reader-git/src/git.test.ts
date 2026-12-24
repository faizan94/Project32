import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { EMPTY, WORKTREE, type FileChange } from '@p32/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createFolderHistory, createGit } from './index.ts';

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'p32 git test-'));
  temps.push(dir);
  return dir;
}

function makeRepo(root = tempDir()) {
  const run = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
  run('init', '-q', '-b', 'main');
  run('config', 'user.name', 'Tester');
  run('config', 'user.email', 'tester@example.test');
  run('config', 'commit.gpgsign', 'false');
  run('config', 'core.autocrlf', 'false');
  const write = (path: string, content: string | Buffer) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const commit = (message = 'change') => {
    run('add', '-A');
    run('commit', '-q', '--allow-empty', '-m', message);
    return run('rev-parse', 'HEAD');
  };
  return { root, run, write, commit, git: createGit(root) };
}

const lines = (prefix: string, count = 10) =>
  Array.from({ length: count }, (_, i) => `${prefix} ${i}\n`).join('');

const change = (
  path: string,
  status: FileChange['status'],
  additions = 0,
  deletions = 0,
  extra: Partial<FileChange> = {},
): FileChange => ({ path, status, additions, deletions, binary: false, ...extra });

const byPath = (list: FileChange[]) => [...list].sort((a, b) => (a.path < b.path ? -1 : 1));

const binary = Buffer.from([0, 1, 2, 3, 0, 255]);
const odd = 'my docs/größe ünï [1] 日本.txt';

/** A repo with one change of every kind, applied by the caller on top of `base`. */
function seeded() {
  const repo = makeRepo();
  repo.write('keep.txt', lines('keep'));
  repo.write('edit.txt', lines('edit'));
  repo.write('gone.txt', lines('gone', 3));
  repo.write('old-name.txt', lines('pure'));
  repo.write('before.txt', lines('mixed'));
  repo.write('folder/a.txt', lines('a'));
  repo.write('folder/deep/b.txt', lines('b'));
  repo.write('image.bin', binary);
  repo.write(odd, lines('odd'));
  return { ...repo, base: repo.commit('base') };
}

function applyChanges({ root, write }: ReturnType<typeof seeded>) {
  write('edit.txt', lines('edit').replace('edit 0', 'changed') + 'more\n');
  unlinkSync(join(root, 'gone.txt'));
  renameSync(join(root, 'old-name.txt'), join(root, 'new-name.txt'));
  renameSync(join(root, 'before.txt'), join(root, 'after.txt'));
  write('after.txt', lines('mixed').replace('mixed 3', 'x'));
  renameSync(join(root, 'folder'), join(root, 'moved'));
  write('image.bin', Buffer.from([0, 9, 9, 9]));
  write(odd, lines('odd') + 'extra\n');
  write('new dir/añadido file.txt', 'one\ntwo\n');
  write('new.bin', binary);
}

const expected = byPath([
  change('after.txt', 'renamed', 1, 1, { oldPath: 'before.txt' }),
  change('edit.txt', 'modified', 2, 1),
  change('gone.txt', 'removed', 0, 3),
  change('image.bin', 'modified', 0, 0, { binary: true }),
  change('moved/a.txt', 'renamed', 0, 0, { oldPath: 'folder/a.txt' }),
  change('moved/deep/b.txt', 'renamed', 0, 0, { oldPath: 'folder/deep/b.txt' }),
  change(odd, 'modified', 1, 0),
  change('new dir/añadido file.txt', 'added', 2, 0),
  change('new-name.txt', 'renamed', 0, 0, { oldPath: 'old-name.txt' }),
  change('new.bin', 'added', 0, 0, { binary: true }),
]);

describe('changes', () => {
  it('reads every kind of change between two commits', async () => {
    const repo = seeded();
    applyChanges(repo);
    const head = repo.commit('head');
    expect(await repo.git.changes(repo.base, head)).toEqual(expected);
    expect(await repo.git.changes(head, head)).toEqual([]);
  });

  it('reads the same from unstaged and untracked files, without touching the repo', async () => {
    const repo = seeded();
    applyChanges(repo);
    const status = repo.run('status', '--porcelain');
    const objects = repo.run('count-objects');
    expect(await repo.git.changes('HEAD', WORKTREE)).toEqual(expected);
    expect(repo.run('status', '--porcelain')).toBe(status);
    expect(repo.run('count-objects')).toBe(objects);
  });

  it('mixes staged, unstaged and untracked, and ignores ignored files', async () => {
    const { git, run, write, commit } = makeRepo();
    write('.gitignore', '*.log\n');
    write('staged.txt', 'a\n');
    write('unstaged.txt', 'a\n');
    write('both.txt', 'a\n');
    write('uncached.txt', 'a\n');
    write('reverted.txt', 'a\n');
    commit();
    write('staged.txt', 'a\nb\n');
    write('reverted.txt', 'b\n');
    run('add', 'staged.txt', 'reverted.txt');
    write('reverted.txt', 'a\n');
    write('unstaged.txt', 'b\n');
    write('both.txt', 'b\n');
    run('add', 'both.txt');
    write('both.txt', 'b\nc\n');
    run('rm', '-q', '--cached', 'uncached.txt');
    write('untracked.txt', '1\n2\n3\n');
    write('debug.log', 'ignored\n');
    expect(await git.changes('HEAD', WORKTREE)).toEqual([
      change('both.txt', 'modified', 2, 1),
      change('staged.txt', 'modified', 1, 0),
      change('unstaged.txt', 'modified', 1, 1),
      change('untracked.txt', 'added', 3, 0),
    ]);
  });

  it('skips a nested repo that is not tracked', async () => {
    const { git, root, write, commit } = makeRepo();
    write('a.txt', 'a\n');
    commit();
    mkdirSync(join(root, 'nested'));
    makeRepo(join(root, 'nested')).write('inner.txt', 'x\n');
    expect(await git.changes('HEAD', WORKTREE)).toEqual([]);
  });

  it('shows a merge conflict as one modified file', async () => {
    const { git, run, write, commit } = makeRepo();
    write('a.txt', 'a\n');
    commit();
    run('checkout', '-q', '-b', 'side');
    write('a.txt', 'side\n');
    commit();
    run('checkout', '-q', 'main');
    write('a.txt', 'main\n');
    commit();
    expect(() => run('merge', 'side')).toThrow();
    const result = await git.changes('HEAD', WORKTREE);
    expect(result.map((c) => [c.path, c.status])).toEqual([['a.txt', 'modified']]);
  });

  it('keeps paths relative to a sub folder', async () => {
    const { root, write, commit } = makeRepo();
    write('app/a.txt', 'a\n');
    write('other.txt', 'a\n');
    commit();
    write('app/a.txt', 'b\n');
    write('app/new.txt', 'n\n');
    write('other.txt', 'b\n');
    const git = createGit(join(root, 'app'));
    expect((await git.changes('HEAD', WORKTREE)).map((c) => c.path)).toEqual(['a.txt', 'new.txt']);
    expect(await git.source('HEAD').list()).toEqual(['a.txt']);
    expect(await git.fileAt('HEAD', 'a.txt')).toBe('a\n');
  });
});

describe('reading files', () => {
  it('lists and reads an older commit', async () => {
    const repo = seeded();
    applyChanges(repo);
    repo.commit('head');
    const source = repo.git.source(repo.base);
    const list = await source.list();
    expect(list).toEqual(
      [
        'before.txt',
        'edit.txt',
        'folder/a.txt',
        'folder/deep/b.txt',
        'gone.txt',
        'image.bin',
        'keep.txt',
        odd,
        'old-name.txt',
      ].sort(),
    );
    expect(await source.read(odd)).toBe(lines('odd'));
    expect(await source.read('gone.txt')).toBe(lines('gone', 3));
    await expect(source.read('new.bin')).rejects.toThrow('not found');
    await source.close();
    expect(await source.read('keep.txt')).toBe(lines('keep'));
    await source.close();
  });

  it('reads many files of many sizes through one source', async () => {
    const { git, write, commit } = makeRepo();
    const contents = Array.from({ length: 300 }, (_, i) =>
      i === 0 ? '' : i === 1 ? 'é\n'.repeat(1_000_000) : `file ${i}\nno newline at end`,
    );
    contents.forEach((text, i) => write(`f/${i}.txt`, text));
    commit();
    const source = git.source('HEAD');
    const read = await Promise.all(contents.map((_, i) => source.read(`f/${i}.txt`)));
    expect(read).toEqual(contents);
    await source.close();
  });

  it('reads a file at a commit or from disk', async () => {
    const { git, write, commit } = makeRepo();
    write('src/a.txt', 'one\n');
    const first = commit();
    write('src/a.txt', 'two\n');
    expect(await git.fileAt(first, 'src/a.txt')).toBe('one\n');
    expect(await git.fileAt(WORKTREE, 'src/a.txt')).toBe('two\n');
    for (const ref of [first, WORKTREE]) {
      for (const path of ['nope.txt', 'src', 'src/', '', '../x', '.git/config']) {
        expect(await git.fileAt(ref, path)).toBeNull();
      }
    }
  });

  it('changes the fingerprint only when content changes', async () => {
    const { git, root, run, write, commit } = makeRepo();
    write('a.txt', 'one\n');
    const first = commit();
    const print = await git.fingerprint(first, 'a.txt');
    const blob = run('rev-parse', `${first}:a.txt`);
    expect(print).toBe(`${blob}:100644`);
    expect(await git.fingerprint(WORKTREE, 'a.txt')).toBe(blob);
    renameSync(join(root, 'a.txt'), join(root, 'b.txt'));
    const second = commit();
    expect(await git.fingerprint(second, 'b.txt')).toBe(print);
    expect(await git.fingerprint(second, 'a.txt')).toBe('');
    expect(await git.fingerprint(WORKTREE, 'a.txt')).toBe('');
    write('b.txt', 'two\n');
    expect(await git.fingerprint(WORKTREE, 'b.txt')).not.toBe(print);

    // The batch form gives the same answers as asking one by one.
    for (const ref of [first, second, WORKTREE]) {
      const many = await git.fingerprints(ref, ['a.txt', 'b.txt', 'nope.txt']);
      for (const path of ['a.txt', 'b.txt', 'nope.txt']) {
        expect(many[path]).toBe(await git.fingerprint(ref, path));
      }
    }
  });
});

describe('repo facts', () => {
  it('handles a folder that is not a repo', async () => {
    expect(await createGit(tempDir()).isRepo()).toBe(false);
    expect(await createGit(join(tempDir(), 'missing')).isRepo()).toBe(false);
  });

  it('handles a repo with no commits', async () => {
    const { git, write } = makeRepo();
    expect(await git.isRepo()).toBe(true);
    expect(await git.info()).toEqual({
      branch: 'main',
      headSha: '',
      dirty: false,
      user: 'Tester',
    });
    expect(await git.refs()).toEqual({ branches: [], commits: [], defaultBase: 'main' });
    write('a.txt', 'a\n');
    expect((await git.info()).dirty).toBe(true);
    await expect(git.changes('HEAD', WORKTREE)).rejects.toThrow('Unknown ref: HEAD');
  });

  it('lists branches and commits', async () => {
    const { git, run, commit } = makeRepo();
    const first = commit('first | "quoted"');
    run('checkout', '-q', '-b', 'feature/x');
    const second = commit('second');
    run('update-ref', 'refs/remotes/origin/trunk', first);
    run('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
    const refs = await git.refs();
    expect(refs.defaultBase).toBe('origin/trunk');
    expect(refs.branches).toEqual([
      { name: 'feature/x', sha: second, current: true, remote: false },
      { name: 'main', sha: first, current: false, remote: false },
      { name: 'origin/trunk', sha: first, current: false, remote: true },
    ]);
    expect(refs.commits.map((c) => [c.sha, c.subject, c.author])).toEqual([
      [second, 'second', 'Tester'],
      [first, 'first | "quoted"', 'Tester'],
    ]);
    expect(Date.parse(refs.commits[0]!.date)).not.toBeNaN();
    expect(await git.mergeBase('main', 'feature/x')).toBe(first);
  });

  it('rejects unknown refs', async () => {
    const { git, commit } = makeRepo();
    commit();
    for (const ref of ['nope', '--all', 'HEAD~5']) {
      await expect(git.resolve(ref)).rejects.toThrow(`Unknown ref: ${ref}`);
    }
    await expect(git.source('nope').list()).rejects.toThrow('Unknown ref');
    await expect(git.fileAt('nope', 'a')).rejects.toThrow('Unknown ref');
  });
});

describe('pull requests', () => {
  it('needs an origin', async () => {
    const { git, commit } = makeRepo();
    commit();
    await expect(git.fetchPullRequest(1)).rejects.toThrow('origin');
  });

  it('fetches the pull request and compares from where it left main', async () => {
    const origin = makeRepo();
    const shared = origin.commit('shared');
    const local = tempDir();
    execFileSync('git', ['clone', '-q', origin.root, local], { stdio: 'pipe' });
    origin.run('checkout', '-q', '-b', 'topic');
    origin.write('pr.txt', 'pr\n');
    const head = origin.commit('pr work');
    origin.run('update-ref', 'refs/pull/7/head', head);
    origin.run('checkout', '-q', 'main');
    origin.commit('main moved on');
    const git = createGit(local);
    expect(await git.fetchPullRequest(7)).toEqual({ base: shared, head });
    expect(await git.resolve('refs/p32/pr-7')).toBe(head);
    expect(await git.changes(shared, head)).toEqual([change('pr.txt', 'added', 1, 0)]);
  });
});

describe('dirtyPaths', () => {
  it('lists edited, renamed and untracked files, and nothing when clean', async () => {
    const repo = makeRepo();
    repo.write('a.txt', 'one\n');
    repo.write('b b.txt', 'one\n');
    repo.commit('base');
    expect(await repo.git.dirtyPaths()).toEqual([]);
    repo.write('a.txt', 'two\n');
    repo.write('new/c.txt', 'x\n');
    repo.run('mv', 'b b.txt', 'd.txt');
    expect(await repo.git.dirtyPaths()).toEqual(['a.txt', 'b b.txt', 'd.txt', 'new/c.txt']);
  });
});

describe('patch', () => {
  it('gives the diff text for the asked files only', async () => {
    const repo = makeRepo();
    repo.write('a.txt', 'one\n');
    repo.write('b.txt', 'one\n');
    const base = repo.commit('base');
    repo.write('a.txt', 'two\n');
    repo.write('b.txt', 'two\n');
    const head = repo.commit('head');
    const text = await repo.git.patch(base, head, ['a.txt']);
    expect(text).toContain('+two');
    expect(text).toContain('a.txt');
    expect(text).not.toContain('b.txt');
    repo.write('a.txt', 'three\n');
    expect(await repo.git.patch(base, WORKTREE, ['a.txt'])).toContain('+three');
    expect(await repo.git.patch(base, head, [])).toBe('');
  });
});

describe('from nothing', () => {
  it('counts every file as new, for a commit and for the files on disk', async () => {
    const repo = makeRepo();
    repo.write('a.ts', lines('a', 3));
    repo.write('src/b.ts', lines('b', 2));
    repo.commit();
    repo.write('c.ts', lines('c', 1));

    expect(await repo.git.changes(EMPTY, 'main')).toEqual([
      change('a.ts', 'added', 3),
      change('src/b.ts', 'added', 2),
    ]);
    expect((await repo.git.changes(EMPTY, WORKTREE)).map((file) => file.path)).toEqual([
      'a.ts',
      'c.ts',
      'src/b.ts',
    ]);
    expect(await repo.git.mergeBase(EMPTY, 'main')).toBe(await repo.git.resolve(EMPTY));
    expect(await repo.git.source(EMPTY).list()).toEqual([]);
    expect(await repo.git.patch(EMPTY, 'main', ['a.ts'])).toContain('+a 0');
  });
});

describe('a folder without git', () => {
  it('keeps snapshots in its own place and reads changes since the last one', async () => {
    const root = tempDir();
    const write = (path: string, content: string) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    };
    write('notes.md', 'one\n');
    write('node_modules/lib/index.js', 'x\n');
    const history = join(root, '.p32', 'history');
    const git = await createFolderHistory(root, history);

    // Before the first snapshot everything is new. The tool's own folder is never part of it.
    expect((await git.changes('HEAD', WORKTREE)).map((file) => file.path)).toEqual(['notes.md']);

    const first = await git.snapshot('', 'Tester');
    expect(await git.changes('HEAD', WORKTREE)).toEqual([]);

    write('notes.md', 'one\ntwo\n');
    write('src/app.ts', 'export {};\n');
    expect(await git.changes(first, WORKTREE)).toEqual([
      change('notes.md', 'modified', 1),
      change('src/app.ts', 'added', 1),
    ]);
    expect(await git.fileAt(first, 'notes.md')).toBe('one\n');

    const refs = await git.refs();
    expect(refs.commits.map((commit) => commit.subject)).toEqual(['Snapshot', 'Empty folder']);
    expect(refs.defaultBase).toBe('snapshots');
    // The folder itself did not become a repo.
    expect(existsSync(join(root, '.git'))).toBe(false);

    // Opening it again finds the same history.
    const again = await createFolderHistory(root, history);
    expect(await again.resolve('HEAD')).toBe(first);
  });
});
