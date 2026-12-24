import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { EMPTY, WORKTREE, type FileChange, type RefList } from '@p32/core';
import { diffCommits, diffWorktree } from './diff.ts';
import { entryAt, hashDisk, hashDiskMany, readDisk } from './files.ts';
import { lsTree } from './tree.ts';
import { currentBranch, defaultBase, findCommit, listRefs } from './refs.ts';
import { fields, git, gitMaybe, keepHistoryIn } from './run.ts';
import { commitSource, type GitFileSource } from './source.ts';

export type { GitFileSource };

export interface Git {
  isRepo(): Promise<boolean>;
  info(): Promise<{ branch: string; headSha: string; dirty: boolean; user: string }>;
  refs(): Promise<RefList>;
  resolve(ref: string): Promise<string>;
  mergeBase(a: string, b: string): Promise<string>;
  source(ref: string): GitFileSource;
  changes(base: string, head: string): Promise<FileChange[]>;
  /** Paths on disk that differ from the last commit, untracked files included. One quick git call. */
  dirtyPaths(): Promise<string[]>;
  fileAt(ref: string, path: string): Promise<string | null>;
  /** Changes when the file's content changes. For commits also when its mode changes. '' when missing. */
  fingerprint(ref: string, path: string): Promise<string>;
  /** fingerprint for many paths at once, with far fewer git calls. */
  fingerprints(ref: string, paths: string[]): Promise<Record<string, string>>;
  /** Unified diff text for the given files. Files that are new and untracked on disk are not in it. */
  patch(base: string, head: string, paths: string[]): Promise<string>;
  fetchPullRequest(number: number): Promise<{ base: string; head: string }>;
  /** Commits every file as it is now. Only for a folder history made by createFolderHistory. */
  snapshot(note: string, by: string): Promise<string>;
}

/** Left out of a plain folder's snapshots. The folder's own .gitignore files count too. */
const NOT_SNAPSHOT = ['.p32/', 'node_modules/', '.venv/', '__pycache__/'];

/**
 * Git for a folder that is not a repo. Its history is kept in `dir`, away from the
 * folder's own files, so the folder never becomes a repo. Each snapshot is one commit.
 */
export async function createFolderHistory(root: string, dir: string): Promise<Git> {
  keepHistoryIn(root, dir);
  if (!(await findCommit(root, 'HEAD').catch(() => null))) {
    await mkdir(dir, { recursive: true });
    await git(root, ['init', '--quiet', '--initial-branch=snapshots']);
    // Files are stored exactly as they are on disk.
    await git(root, ['config', 'core.autocrlf', 'false']);
    await mkdir(join(dir, 'info'), { recursive: true });
    await writeFile(join(dir, 'info', 'exclude'), `${NOT_SNAPSHOT.join('\n')}\n`, 'utf8');
    await commit(root, 'Empty folder', 'p32');
  }
  return createGit(root);
}

function commit(root: string, note: string, by: string): Promise<string> {
  const who = ['-c', `user.name=${by || 'p32'}`, '-c', 'user.email=p32@localhost'];
  const flags = ['--allow-empty', '--no-verify', '--no-gpg-sign', '--quiet'];
  return git(root, [...who, 'commit', ...flags, '-m', note]);
}

/** Git for one project folder. All paths are relative to it, with forward slashes. */
export function createGit(root: string): Git {
  let nothing: Promise<string> | undefined;
  /** The id git gives to a tree with no files. Git knows it without it being stored. */
  const emptyTree = (): Promise<string> =>
    (nothing ??= git(root, ['hash-object', '-t', 'tree', '--stdin'], { input: '' }).then((out) =>
      out.trim(),
    ));

  async function resolve(ref: string): Promise<string> {
    if (ref === EMPTY || ref === (await emptyTree())) return emptyTree();
    const sha = await findCommit(root, ref);
    if (!sha) throw new Error(`Unknown ref: ${ref}`);
    return sha;
  }

  async function mergeBase(a: string, b: string): Promise<string> {
    // Nothing is the start of everything.
    if ((await resolve(a)) === (await emptyTree())) return emptyTree();
    const output = await gitMaybe(root, ['merge-base', await resolve(a), await resolve(b)]);
    if (!output) throw new Error(`No common history between ${a} and ${b}`);
    return output.trim();
  }

  function source(ref: string): GitFileSource {
    return commitSource(root, () => resolve(ref));
  }

  return {
    resolve,
    mergeBase,
    source,
    refs: () => listRefs(root),

    async isRepo() {
      try {
        return (await git(root, ['rev-parse', '--is-inside-work-tree'])).trim() === 'true';
      } catch {
        return false;
      }
    },

    async info() {
      const [branch, headSha, status, user] = await Promise.all([
        currentBranch(root),
        findCommit(root, 'HEAD'),
        git(root, ['status', '--porcelain', '-z', '--untracked-files=normal', '--', '.']),
        gitMaybe(root, ['config', 'user.name']),
      ]);
      return { branch, headSha: headSha ?? '', dirty: status !== '', user: user?.trim() ?? '' };
    },

    async changes(base, head) {
      const from = await resolve(base);
      if (head === WORKTREE) return diffWorktree(root, from);
      return diffCommits(root, from, await resolve(head));
    },

    async dirtyPaths() {
      const status = await git(root, [
        'status',
        '--porcelain',
        '-z',
        '--untracked-files=all',
        '--',
        '.',
      ]);
      const paths: string[] = [];
      const records = fields(status);
      for (let i = 0; i < records.length; i += 1) {
        const record = records[i] ?? '';
        paths.push(record.slice(3));
        // A rename or copy is followed by one more record: the old path.
        if (/[RC]/.test(record.slice(0, 2))) paths.push(records[(i += 1)] ?? '');
      }
      return paths.sort();
    },

    async fileAt(ref, path) {
      if (ref === WORKTREE) return readDisk(root, path);
      const entry = await entryAt(root, await resolve(ref), path);
      if (entry?.type !== 'blob') return null;
      return git(root, ['cat-file', 'blob', entry.sha]);
    },

    async fingerprint(ref, path) {
      if (ref === WORKTREE) return hashDisk(root, path);
      const entry = await entryAt(root, await resolve(ref), path);
      // The mode is part of it, so making a file runnable counts as a change.
      return entry ? `${entry.sha}:${entry.mode}` : '';
    },

    async fingerprints(ref, paths) {
      if (paths.length === 0) return {};
      if (ref === WORKTREE) return hashDiskMany(root, paths);
      const entries = await lsTree(root, ['-r', await resolve(ref)]);
      const found = new Map(entries.map((entry) => [entry.path, `${entry.sha}:${entry.mode}`]));
      return Object.fromEntries(paths.map((path) => [path, found.get(path) ?? '']));
    },

    async patch(base, head, paths) {
      if (paths.length === 0) return '';
      const range =
        head === WORKTREE ? [await resolve(base)] : [await resolve(base), await resolve(head)];
      return git(root, ['diff', '-M', '--no-color', '--no-ext-diff', ...range, '--', ...paths]);
    },

    async snapshot(note, by) {
      await git(root, ['add', '--all', '--', '.']);
      await commit(root, note.trim() || 'Snapshot', by);
      return resolve('HEAD');
    },

    async fetchPullRequest(number) {
      if (!Number.isSafeInteger(number) || number < 1) {
        throw new Error(`Not a pull request number: ${number}`);
      }
      if ((await gitMaybe(root, ['config', 'remote.origin.url'])) === null) {
        throw new Error('This repo has no "origin" remote, so pull requests cannot be fetched.');
      }
      const ref = `refs/p32/pr-${number}`;
      // The branches are refreshed too: a stale base would add commits to the review.
      await git(root, [
        'fetch',
        '--no-tags',
        'origin',
        '+refs/heads/*:refs/remotes/origin/*',
        `+pull/${number}/head:${ref}`,
      ]);
      const name = await defaultBase(root);
      const base = (await findCommit(root, `refs/remotes/origin/${name}`))
        ? `origin/${name}`
        : name;
      return { base: await mergeBase(ref, base), head: await resolve(ref) };
    },
  };
}
