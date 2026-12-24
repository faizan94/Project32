import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer as createHttp } from 'node:http';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchFrom } from './fetch.ts';
import { createGit } from './index.ts';

const temps: string[] = [];
const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) server.close();
  for (const dir of temps.splice(0))
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'p32 fetch test-'));
  temps.push(dir);
  return dir;
}

function repo() {
  const root = tempDir();
  const run = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
  run('init', '-q', '-b', 'main');
  run('config', 'user.name', 'Tester');
  run('config', 'user.email', 't@example.test');
  const commit = (message: string) => {
    run('commit', '-q', '--allow-empty', '-m', message);
    return run('rev-parse', 'HEAD');
  };
  return { root, run, commit, git: createGit(root) };
}

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://me:secret@127.0.0.1:${(server.address() as AddressInfo).port}/x.git`;
}

const names = async (git: ReturnType<typeof createGit>, remote = true) =>
  (await git.refs()).branches.filter((b) => b.remote === remote).map((b) => b.name);

describe('the list of branches', () => {
  it('has local and remote branches of every remote, with slashes, and no tags', async () => {
    const { run, commit, git } = repo();
    const sha = commit('one');
    run('branch', 'team/a/fix');
    run('tag', 'v1');
    run('update-ref', 'refs/remotes/origin/team/b', sha);
    run('update-ref', 'refs/remotes/upstream/main', sha);
    expect(await names(git, false)).toEqual(['main', 'team/a/fix']);
    expect(await names(git)).toEqual(['origin/team/b', 'upstream/main']);
    for (const name of [...(await names(git)), 'team/a/fix'])
      expect(await git.resolve(name)).toBe(sha);
  });

  it('has no current branch on a detached HEAD', async () => {
    const { run, commit, git } = repo();
    commit('one');
    run('checkout', '-q', '--detach');
    const refs = await git.refs();
    expect(refs.branches.map((b) => [b.name, b.current])).toEqual([['main', false]]);
    expect(refs.defaultBase).toBe('main');
  });

  it('takes the branch when a tag has the same name', async () => {
    const { run, commit, git } = repo();
    commit('one');
    run('tag', 'main');
    const newest = commit('two');
    expect(await git.resolve('main')).toBe(newest);
    expect(await git.resolve('refs/tags/main')).not.toBe(newest);
    expect(await git.resolve('main~1')).not.toBe(newest);
  });

  it('offers the main branch of the remote when there is no local one', async () => {
    const { run, commit, git } = repo();
    const sha = commit('one');
    run('checkout', '-q', '-b', 'work');
    run('branch', '-D', 'main');
    run('update-ref', 'refs/remotes/origin/main', sha);
    expect((await git.refs()).defaultBase).toBe('origin/main');
  });
});

describe('fetching branches', () => {
  it('brings new ones, drops deleted ones, and tells when, also in a clone of one branch', async () => {
    const origin = repo();
    origin.commit('one');
    origin.run('branch', 'old');
    const root = tempDir();
    execFileSync('git', ['clone', '-q', '--single-branch', origin.root, root], { stdio: 'pipe' });
    const git = createGit(root);
    expect((await git.refs()).lastFetchedAt).toBeUndefined();
    expect(await git.fetchBranches()).toEqual([]);
    expect(await names(git)).toEqual(['origin/main', 'origin/old']);
    origin.run('branch', '-D', 'old');
    origin.run('checkout', '-q', '-b', 'team/new');
    const sha = origin.commit('two');
    origin.run('tag', 'v2');
    await git.fetchBranches();
    expect(await names(git)).toEqual(['origin/main', 'origin/team/new']);
    expect(await git.resolve('origin/team/new')).toBe(sha);
    const age = Date.now() - Date.parse((await git.refs()).lastFetchedAt ?? '');
    expect(age).toBeLessThan(60_000);
  });

  it('goes on when one of the remotes does not work, and fails when none does', async () => {
    const origin = repo();
    origin.commit('one');
    const { run, git } = repo();
    await expect(git.fetchBranches()).rejects.toThrow('no remote');
    run('remote', 'add', 'broken', join(tempDir(), 'gone'));
    await expect(git.fetchBranches()).rejects.toThrow('gone');
    expect((await git.refs()).lastFetchedAt).toBeUndefined();
    run('remote', 'add', 'origin', origin.root);
    expect((await git.fetchBranches()).join()).toContain('gone');
    expect(await names(git)).toEqual(['origin/main']);
    expect((await git.refs()).lastFetchedAt).toBeDefined();
  });

  it('never asks for a password, and says how to sign in', async () => {
    const url = await listen(
      createHttp((_, answer) => {
        answer.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end();
      }),
    );
    const { root, run, git } = repo();
    run('remote', 'add', 'origin', url.replace('me:secret@', ''));
    const asked = join(root, 'asked.txt').replaceAll('\\', '/');
    const script = join(root, 'ask.sh');
    writeFileSync(script, `#!/bin/sh\necho yes > '${asked}'\necho x\n`, { mode: 0o755 });
    const before = process.env.GIT_ASKPASS;
    process.env.GIT_ASKPASS = script.replaceAll('\\', '/');
    try {
      await expect(git.fetchBranches()).rejects.toThrow('Run "git fetch origin" once');
      await expect(git.fetchPullRequest(1)).rejects.toThrow('Run "git fetch origin" once');
    } finally {
      if (before === undefined) delete process.env.GIT_ASKPASS;
      else process.env.GIT_ASKPASS = before;
    }
    expect(existsSync(asked)).toBe(false);
  });

  it('gives up on a server that never answers, and shows no password', async () => {
    const url = await listen(createServer((socket) => void socket.on('error', () => {})));
    const { root, run } = repo();
    run('remote', 'add', 'origin', url);
    const start = Date.now();
    await expect(fetchFrom(root, 'origin', [], [], 1500)).rejects.toThrow('did not answer');
    expect(Date.now() - start).toBeLessThan(4000);
    const closed = createHttp((_, answer) => void answer.writeHead(500).end());
    run('remote', 'set-url', 'origin', await listen(closed));
    const error = await fetchFrom(root, 'origin', []).catch((e: Error) => e.message);
    expect(error).toContain('500');
    expect(error).not.toContain('secret');
  });
});
