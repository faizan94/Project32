import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { EMPTY, WORKTREE } from '@p32/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createFolderHistory, createGit } from './index.ts';

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'p32 cöpy tëst-'));
  temps.push(dir);
  return dir;
}

const write = (root: string, path: string, content: string | Buffer) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

function makeRepo(root = tempDir()) {
  const run = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
  run('init', '-q', '-b', 'main');
  run('config', 'user.name', 'Tester');
  run('config', 'user.email', 'tester@example.test');
  run('config', 'commit.gpgsign', 'false');
  run('config', 'core.autocrlf', 'false');
  const commit = (author = 'Tester') => {
    run('add', '-A');
    run('commit', '-q', '--allow-empty', '-m', 'x', `--author=${author} <a@example.test>`);
    return run('rev-parse', 'HEAD');
  };
  return { root, run, commit, git: createGit(root) };
}

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(dir.length + 1)
        .replaceAll('\\', '/'),
    )
    .sort();

const bytes = Buffer.from([0, 1, 13, 10, 10, 13, 200, 255]);
const odd = 'my döcs/größe [1] 日本.txt';

describe('a copy', () => {
  it('holds a commit byte for byte, not what is on disk now', async () => {
    const { root, run, commit, git } = makeRepo();
    write(root, 'image.bin', bytes);
    write(root, odd, 'one\r\ntwo\n');
    const old = commit();
    write(root, odd, 'changed\n');
    write(root, 'later.txt', 'x\n');
    const status = run('status', '--porcelain');
    const index = readFileSync(join(root, '.git/index'));
    // A setting of the person must not change what runs.
    run('config', 'core.autocrlf', 'true');
    const dir = tempDir();
    await git.copyTo(old, dir);
    expect(filesIn(dir)).toEqual(['image.bin', odd]);
    expect(readFileSync(join(dir, 'image.bin'))).toEqual(bytes);
    expect(readFileSync(join(dir, odd), 'utf8')).toBe('one\r\ntwo\n');
    run('config', 'core.autocrlf', 'false');
    expect(run('status', '--porcelain')).toBe(status);
    expect(readFileSync(join(root, '.git/index'))).toEqual(index);
  });

  it('holds the disk with files that are not committed, and none that were deleted', async () => {
    const { root, run, commit, git } = makeRepo();
    write(root, '.gitignore', '*.log\n');
    write(root, 'a.txt', 'one\n');
    write(root, 'gone.txt', 'x\n');
    commit();
    write(root, 'a.txt', 'two\n');
    write(root, 'ünï new/b.txt', 'new\n');
    write(root, 'noise.log', 'x\n');
    rmSync(join(root, 'gone.txt'));
    const before = [run('status', '--porcelain'), run('count-objects')];
    const dir = tempDir();
    await git.copyTo(WORKTREE, dir);
    expect(filesIn(dir)).toEqual(['.gitignore', 'a.txt', 'ünï new/b.txt']);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('two\n');
    expect([run('status', '--porcelain'), run('count-objects')]).toEqual(before);
  });

  it('works for a plain folder, its snapshots, and for nothing', async () => {
    const root = tempDir();
    write(root, 'a.txt', 'one\n');
    const git = await createFolderHistory(root, join(root, '.p32', 'history'));
    const first = await git.snapshot('first', 'me');
    write(root, 'a.txt', 'two\n');
    const [then, now, nothing] = [tempDir(), tempDir(), tempDir()];
    await git.copyTo(first, then);
    await git.copyTo(WORKTREE, now);
    await git.copyTo(EMPTY, nothing);
    expect(readFileSync(join(then, 'a.txt'), 'utf8')).toBe('one\n');
    expect(readFileSync(join(now, 'a.txt'), 'utf8')).toBe('two\n');
    expect(filesIn(nothing)).toEqual([]);
  });

  it('holds only the project when that is a folder inside a bigger repo', async () => {
    const { root, commit } = makeRepo();
    write(root, 'top.txt', 'x\n');
    const before = commit();
    write(root, 'apps/shöp/src/a.txt', 'x\n');
    const after = commit();
    const git = createGit(join(root, 'apps/shöp'));
    const [there, notYet, disk] = [tempDir(), tempDir(), tempDir()];
    await git.copyTo(after, there);
    await git.copyTo(before, notYet);
    await git.copyTo(WORKTREE, disk);
    expect(filesIn(there)).toEqual(['src/a.txt']);
    expect(filesIn(disk)).toEqual(['src/a.txt']);
    expect(filesIn(notYet)).toEqual([]);
  });

  it('turns a link into a plain file, so it leads nowhere', async () => {
    const { root, run, git } = makeRepo();
    const secret = join(tempDir(), 'secret.txt');
    writeFileSync(secret, 'secret');
    write(root, 'target', secret);
    const blob = run('hash-object', '-w', 'target');
    run('config', 'core.symlinks', 'true');
    run('update-index', '--add', '--cacheinfo', `120000,${blob},link.txt`);
    run('commit', '-q', '-m', 'link');
    const dir = tempDir();
    await git.copyTo('HEAD', dir);
    expect(lstatSync(join(dir, 'link.txt')).isSymbolicLink()).toBe(false);
    expect(readFileSync(join(dir, 'link.txt'), 'utf8')).toBe(secret);
    expect(existsSync(join(dir, '.git'))).toBe(false);
  });
});

describe('authors', () => {
  it('are those between two points, sorted, each once', async () => {
    const { root, commit, git } = makeRepo();
    write(root, 'a.txt', 'start');
    const first = commit('Before');
    for (const name of ['Zoë', 'Anna', 'Zoë']) {
      write(root, 'a.txt', `${name}${Math.random()}`);
      commit(name);
    }
    expect(await git.authors(first, 'main')).toEqual(['Anna', 'Zoë']);
    expect(await git.authors(first, WORKTREE)).toEqual(['Anna', 'Zoë']);
    expect(await git.authors('main', 'main')).toEqual([]);
    expect(await git.authors(EMPTY, 'main')).toEqual(['Anna', 'Before', 'Zoë']);
    await expect(git.authors(first, 'no-such-branch')).rejects.toThrow('Unknown ref');
  });

  it('are not named for snapshots, which only say who saved them', async () => {
    const root = tempDir();
    write(root, 'a.txt', 'one\n');
    const git = await createFolderHistory(root, join(root, '.p32', 'history'));
    const first = await git.snapshot('first', 'me');
    expect(await git.authors(EMPTY, first)).toEqual([]);
  });
});
