import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { EMPTY, WORKTREE, type FileChange } from '@p32/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createFolderHistory, createGit, insidePath, readOldHistory, type Git } from './index.ts';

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

const dirty = async (git: Git) =>
  (await git.diskEntries()).filter((entry) => entry.dirty).map((entry) => entry.path);

const change = (
  path: string,
  status: FileChange['status'],
  additions = 0,
  deletions = 0,
  extra: Partial<FileChange> = {},
): FileChange => ({ path, status, additions, deletions, binary: false, ...extra });

const changes = async (git: Git, base: string, head: string) =>
  (await git.compare(base, head)).files;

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
    expect(await changes(repo.git, repo.base, head)).toEqual(expected);
    expect(await changes(repo.git, head, head)).toEqual([]);
  });

  it('reads the same from unstaged and untracked files, without touching the repo', async () => {
    const repo = seeded();
    applyChanges(repo);
    const status = repo.run('status', '--porcelain');
    const objects = repo.run('count-objects');
    expect(await changes(repo.git, 'HEAD', WORKTREE)).toEqual(expected);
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
    expect(await changes(git, 'HEAD', WORKTREE)).toEqual([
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
    expect(await changes(git, 'HEAD', WORKTREE)).toEqual([]);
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
    const result = await changes(git, 'HEAD', WORKTREE);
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
    expect((await changes(git, 'HEAD', WORKTREE)).map((c) => c.path)).toEqual(['a.txt', 'new.txt']);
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

  it('gives the content of both sides, the same for disk and for a commit', async () => {
    const { git, root, run, write, commit } = makeRepo();
    write('a.txt', 'one\n');
    write('b.txt', 'two\n');
    const first = commit();
    const blob = run('rev-parse', `${first}:b.txt`);
    write('a.txt', 'changed\n');
    renameSync(join(root, 'b.txt'), join(root, 'c.txt'));
    const disk = await git.compare(first, WORKTREE);
    expect(disk.before['b.txt']).toBe(`${blob}:100644`);
    expect(disk.after['c.txt']).toBe(`${blob}:100644`);
    expect(disk.after['a.txt']).not.toBe(disk.before['a.txt']);
    // Committing exactly what is on disk changes nothing.
    expect(await git.compare(first, commit())).toEqual(disk);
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
      user: 'Tester',
    });
    expect(await git.refs()).toEqual({ branches: [], commits: [], defaultBase: 'main' });
    write('a.txt', 'a\n');
    await expect(changes(git, 'HEAD', WORKTREE)).rejects.toThrow('Unknown ref: HEAD');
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
    expect(await changes(git, shared, head)).toEqual([change('pr.txt', 'added', 1, 0)]);
  });
});

describe('a merged pull request', () => {
  it('is compared with the base as it was before the merge, and says so', async () => {
    const origin = makeRepo();
    origin.write('a.txt', '1\n');
    const shared = origin.commit('shared');
    const local = tempDir();
    execFileSync('git', ['clone', '-q', origin.root, local], { stdio: 'pipe' });
    origin.run('checkout', '-q', '-b', 'topic');
    origin.write('pr.txt', 'x\n');
    const head = origin.commit('pr work');
    origin.run('update-ref', 'refs/pull/7/head', head);
    origin.run('checkout', '-q', 'main');
    origin.run('merge', '-q', '--no-ff', '-m', 'merge', 'topic');
    origin.write('later.txt', 'x\n');
    origin.commit('main moved on');
    const git = createGit(local);
    const found = await git.fetchPullRequest(7);
    expect(found).toMatchObject({ base: shared, head });
    expect(found.note).toContain('Already merged');
    // Fast forward: no merge commit says where it started.
    origin.run('checkout', '-q', '-b', 'fast');
    origin.run('update-ref', 'refs/pull/8/head', origin.commit('more'));
    origin.run('checkout', '-q', 'main');
    origin.run('merge', '-q', '--ff-only', 'fast');
    await expect(git.fetchPullRequest(8)).rejects.toThrow('already part of origin/main');
  });
});

describe('diskEntries', () => {
  it('lists edited, renamed and untracked files, and nothing when clean', async () => {
    const repo = makeRepo();
    repo.write('a.txt', 'one\n');
    repo.write('b b.txt', 'one\n');
    repo.commit('base');
    expect(await dirty(repo.git)).toEqual([]);
    repo.write('a.txt', 'two\n');
    repo.write('new/c.txt', 'x\n');
    repo.run('mv', 'b b.txt', 'd.txt');
    expect(await dirty(repo.git)).toEqual(['a.txt', 'b b.txt', 'd.txt', 'new/c.txt']);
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
    const text = await repo.git.patch(base, head, [change('a.txt', 'modified')]);
    expect(text).toContain('+two');
    expect(text).toContain('a.txt');
    expect(text).not.toContain('b.txt');
    repo.write('a.txt', 'three\n');
    expect(await repo.git.patch(base, WORKTREE, [change('a.txt', 'modified')])).toContain('+three');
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

    expect(await changes(repo.git, EMPTY, 'main')).toEqual([
      change('a.ts', 'added', 3),
      change('src/b.ts', 'added', 2),
    ]);
    expect((await changes(repo.git, EMPTY, WORKTREE)).map((file) => file.path)).toEqual([
      'a.ts',
      'c.ts',
      'src/b.ts',
    ]);
    expect(await repo.git.mergeBase(EMPTY, 'main')).toBe(await repo.git.resolve(EMPTY));
    expect(await repo.git.source(EMPTY).list()).toEqual([]);
    expect(await repo.git.patch(EMPTY, 'main', [change('a.ts', 'added')])).toContain('+a 0');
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
    expect((await changes(git, 'HEAD', WORKTREE)).map((file) => file.path)).toEqual(['notes.md']);

    const first = await git.snapshot('', 'Tester');
    expect(await changes(git, 'HEAD', WORKTREE)).toEqual([]);

    write('notes.md', 'one\ntwo\n');
    write('src/app.ts', 'export {};\n');
    expect(await changes(git, first, WORKTREE)).toEqual([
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

describe('a sub folder of a repo', () => {
  /** The same file name at the top and in the project folder, with other content. */
  function nestedProject() {
    const repo = makeRepo();
    repo.write('a.ts', 'top\n');
    repo.write('pkg/a.ts', 'one\n');
    repo.commit();
    return { ...repo, project: createGit(join(repo.root, 'pkg')) };
  }

  it('reads the file in the folder, not the one with the same name at the top', async () => {
    const { run, write, commit, project } = nestedProject();
    write('pkg/a.ts', 'two\n');
    const seen = await project.compare('HEAD', WORKTREE);
    expect(seen.files).toEqual([change('a.ts', 'modified', 1, 1)]);
    write('pkg/a.ts', 'three\n');
    const later = await project.compare('HEAD', WORKTREE);
    expect(later.after['a.ts']).not.toBe(seen.after['a.ts']);
    commit();
    expect(later.after['a.ts']).toBe(`${run('rev-parse', 'HEAD:pkg/a.ts')}:100644`);
  });

  it('gives dirty paths and disk files from the folder', async () => {
    const { write, project } = nestedProject();
    write('a.ts', 'top changed\n');
    write('pkg/a.ts', 'two\n');
    write('pkg/new.ts', 'x\n');
    expect(await dirty(project)).toEqual(['a.ts', 'new.ts']);
    expect(await project.diskFiles()).toEqual(['a.ts', 'new.ts']);
  });
});

describe('isRepo', () => {
  it('is false for a folder a bigger repo ignores, unless files in it are tracked', async () => {
    const { root, run, write, commit } = makeRepo();
    write('.gitignore', 'work/\n');
    write('work/a.ts', 'a\n');
    write('src/b.ts', 'b\n');
    commit();
    expect(await createGit(join(root, 'work')).isRepo()).toBe(false);
    expect(await createGit(join(root, 'src')).isRepo()).toBe(true);
    run('add', '-f', 'work/a.ts');
    expect(await createGit(join(root, 'work')).isRepo()).toBe(true);
  });

  it('shows a git problem instead of calling the folder plain', async () => {
    const { git } = makeRepo();
    process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER = '1';
    try {
      await expect(git.isRepo()).rejects.toThrow('dubious ownership');
    } finally {
      delete process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER;
    }
  });
});

describe('patch of many files', () => {
  it('has every file, moves in one piece, and new files on disk', async () => {
    const repo = makeRepo();
    repo.write('old.txt', lines('moved'));
    repo.write('lib/a.ts', 'one\n');
    const base = repo.commit();
    renameSync(join(repo.root, 'old.txt'), join(repo.root, 'zz.txt'));
    repo.write('lib/a.ts', 'two\n');
    // The end of its path is the same as that of lib/a.ts.
    repo.write('a.ts', 'brand new\n');
    for (let i = 0; i < 700; i += 1) repo.write(`${'long-name-'.repeat(8)}/${i}.ts`, `f${i}\n`);
    const files = await changes(repo.git, base, WORKTREE);
    const text = await repo.git.patch(base, WORKTREE, files);
    expect(text.match(/^diff --git /gm)).toHaveLength(files.length);
    expect(text).toContain('+brand new');
    expect(text).toContain('rename from old.txt');
  });
});

describe('paths that lead out', () => {
  const windows = process.platform === 'win32';

  it('never reads outside the project, in .git or in the snapshots', async () => {
    const outside = tempDir();
    writeFileSync(join(outside, 'secret.txt'), 'SECRET');
    const { root, git, write, commit } = makeRepo();
    write('src/a.ts', 'fine\n');
    write('.p32/history/config', 'SECRET');
    commit();
    symlinkSync(outside, join(root, 'link'), 'junction');
    symlinkSync(join(root, '.git'), join(root, 'dotgit'), 'junction');
    symlinkSync(join(root, '.p32'), join(root, 'own'), 'junction');
    const paths = [
      '',
      '.',
      '..',
      '../secret.txt',
      'src/../../x',
      join(outside, 'secret.txt'),
      '/etc/passwd',
      '.git',
      '.git/config',
      '.GIT/config',
      'src/../.git/config',
      'dotgit/config',
      'link/secret.txt',
      '.p32/history/config',
      '.P32/History/config',
      'own/history/config',
      'a\0b',
      ...(windows
        ? [
            'GIT~1/config',
            'git~1/config',
            'P32~1/history/config',
            '.git./config',
            '.git /config',
            '.git::$INDEX_ALLOCATION/config',
            '.git\\config',
            'src\\..\\.git\\config',
            'src/a.ts:stream',
            'src/a.ts::$DATA',
            'C:secret.txt',
            '\\\\?\\C:\\Windows\\win.ini',
            '//localhost/C$/Windows/win.ini',
          ]
        : []),
    ];
    for (const path of paths) {
      expect(await git.fileAt(WORKTREE, path), path).toBeNull();
      expect(await git.fileAt('HEAD', path), path).toBeNull();
      expect(await insidePath(root, path), path).toBeNull();
    }
    expect(await git.fileAt(WORKTREE, 'src/a.ts')).toBe('fine\n');
    expect(await insidePath(root, 'new/folder/file.md')).not.toBeNull();
    // Files behind a folder link are not the project's own files.
    expect((await git.diskFiles()).filter((path) => path.startsWith('link'))).toEqual([]);
    expect((await changes(git, 'HEAD', WORKTREE)).map((c) => c.path)).not.toContain(
      'link/secret.txt',
    );
  });
});

describe('snapshots', () => {
  async function plain() {
    const root = tempDir();
    const write = (path: string, content: string) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    };
    write('a.ts', 'one\n');
    const dir = join(root, '.p32', 'history');
    return { root, write, dir, git: await createFolderHistory(root, dir) };
  }

  it('includes the files of a repo inside the folder', async () => {
    const { root, write, git } = await plain();
    write('.gitignore', '*.tmp\n');
    write('lib/b.ts', 'one\n');
    write('lib/x.tmp', 'x\n');
    write('lib/skip.log', 'x\n');
    write('lib/.gitignore', '*.log\n');
    makeRepo(join(root, 'lib')).write('deep/c.ts', 'one\n');
    makeRepo(join(root, 'lib', 'deep'));
    const all = ['.gitignore', 'a.ts', 'lib/.gitignore', 'lib/b.ts', 'lib/deep/c.ts'];
    expect((await changes(git, EMPTY, WORKTREE)).map((c) => c.path)).toEqual(all);
    expect(await git.diskFiles()).toEqual(all);
    expect(await dirty(git)).toEqual(all);
    const sha = await git.snapshot('', 'Tester');
    expect(await git.source(sha).list()).toEqual(all);
    write('lib/b.ts', 'two\n');
    write('lib/new.ts', 'new\n');
    expect((await changes(git, sha, WORKTREE)).map((c) => c.path)).toEqual([
      'lib/b.ts',
      'lib/new.ts',
    ]);
  });

  it('saves nothing when the check refuses', async () => {
    const { git } = await plain();
    const before = await git.resolve('HEAD');
    const refuse = async (sha: string) => {
      expect(await git.fileAt(sha, 'a.ts')).toBe('one\n');
      throw new Error('no');
    };
    await expect(git.snapshot('', 'T', refuse)).rejects.toThrow('no');
    expect(await git.resolve('HEAD')).toBe(before);
    expect((await changes(git, 'HEAD', WORKTREE)).map((c) => c.path)).toEqual(['a.ts']);
  });

  it('works for a folder with no files, and after a crash left locks behind', async () => {
    const { root, dir, git } = await plain();
    unlinkSync(join(root, 'a.ts'));
    await git.snapshot('empty', 'T');
    for (const name of ['index.lock', 'HEAD.lock', 'refs/heads/snapshots.lock'])
      writeFileSync(join(dir, name), '');
    mkdirSync(join(dir, 'stage-old'));
    const again = await createFolderHistory(root, dir);
    await again.snapshot('works', 'T');
    expect((await again.refs()).commits[0]?.subject).toBe('works');
    expect(existsSync(join(dir, 'stage-old'))).toBe(false);
  });

  it("ignores the person's own git settings: hooks, ignore lists, line endings", async () => {
    const config = tempDir();
    mkdirSync(join(config, 'hooks'));
    const hook = '#!/bin/sh\necho ran >> "$(dirname "$0")/ran.txt"\n';
    for (const name of ['post-commit', 'reference-transaction', 'pre-commit'])
      writeFileSync(join(config, 'hooks', name), hook, { mode: 0o755 });
    writeFileSync(join(config, 'ignore'), '*.ts\n');
    const slashes = config.replaceAll('\\', '/');
    writeFileSync(
      join(config, 'config'),
      `[core]\nhooksPath = "${slashes}/hooks"\nexcludesFile = "${slashes}/ignore"\nautocrlf = true\nsafecrlf = true\n`,
    );
    process.env.GIT_CONFIG_GLOBAL = join(config, 'config');
    try {
      const { write, git } = await plain();
      write('b.ts', 'crlf\r\nmixed\n');
      const sha = await git.snapshot('', 'T');
      expect(await git.source(sha).list()).toEqual(['a.ts', 'b.ts']);
      expect(await git.fileAt(sha, 'b.ts')).toBe('crlf\r\nmixed\n');
      expect(existsSync(join(config, 'hooks', 'ran.txt'))).toBe(false);
    } finally {
      delete process.env.GIT_CONFIG_GLOBAL;
    }
  });

  it('hold the exact bytes, whatever .gitattributes in the folder says', async () => {
    const { write, git } = await plain();
    write('.gitattributes', '* text=auto ident\n');
    write('b.ts', 'one $Id$\r\ntwo\r\n');
    const sha = await git.snapshot('', 'T');
    expect(await git.fileAt(sha, 'b.ts')).toBe('one $Id$\r\ntwo\r\n');
  });

  it('stay readable after the folder becomes a repo', async () => {
    const { root, write, dir, git } = await plain();
    const old = await git.snapshot('', 'T');
    // Another path to the same folder, because this process still ties the first one to its history.
    const same = join(tempDir(), 'same');
    symlinkSync(root, same, 'junction');
    makeRepo(same);
    write('a.ts', 'two\n');
    const repo = createGit(same);
    await expect(repo.resolve(old)).rejects.toThrow('Unknown ref');
    readOldHistory(same, dir);
    expect(await changes(repo, old, WORKTREE)).toContainEqual(change('a.ts', 'modified', 1, 1));
  });
});

describe.runIf(process.platform === 'win32')('a file another program keeps locked', () => {
  /** Opens a file so that nobody else can read it, until the returned function is called. */
  async function lockFile(path: string): Promise<() => Promise<void>> {
    const script = `$f=[IO.File]::Open('${path}','Open','ReadWrite','None'); 'ready'; [Console]::In.ReadLine()`;
    const child = spawn('powershell', ['-NoProfile', '-Command', script]);
    await once(child.stdout, 'data');
    return async () => {
      child.stdin.end('\n');
      await once(child, 'close');
    };
  }

  it('is listed as unreadable and does not block the rest', async () => {
    const { root, git, write, commit } = makeRepo();
    write('a.txt', 'one\n');
    write('tracked.db', 'one\n');
    commit();
    write('a.txt', 'two\n');
    write('tracked.db', 'two, longer\n');
    write('new.db', 'x\n');
    write('new.txt', 'x\n');
    const free = [await lockFile(join(root, 'tracked.db')), await lockFile(join(root, 'new.db'))];
    try {
      const found = await git.compare('HEAD', WORKTREE);
      expect(found.files).toEqual([
        change('a.txt', 'modified', 1, 1),
        change('new.db', 'added'),
        change('new.txt', 'added', 1),
        change('tracked.db', 'modified'),
      ]);
      expect(Object.keys(found.blocked).sort()).toEqual(['new.db', 'tracked.db']);
    } finally {
      for (const done of free) await done();
    }
    expect((await git.compare('HEAD', WORKTREE)).blocked).toEqual({});
  });
});
