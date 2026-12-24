import { stat } from 'node:fs/promises';
import type { RefList } from '@p32/core';
import { git, gitFields, gitMaybe } from './run.ts';

const COMMIT_LIMIT = 50;

// A name that can be a branch, and steps back from it such as ~2.
// Not a full commit id, a full ref name, or another sign of git.
const MAYBE_BRANCH = /^(?!-|refs\/|[0-9a-f]{40,64}$|.*@\{)([^\s~^:?*[\\]+)([~^].*)?$/;

/**
 * By itself git takes a tag before a branch of the same name. Here a name means the branch,
 * so its name is replaced by the commit it is on.
 */
async function branchFirst(root: string, ref: string): Promise<{ id: string; isCommit: boolean }> {
  const [, name, steps = ''] = MAYBE_BRANCH.exec(ref) ?? [];
  if (!name || name === 'HEAD') return { id: ref, isCommit: false };
  const names = [`refs/heads/${name}`, `refs/remotes/${name}`];
  const output = await git(root, ['for-each-ref', '--format=%(objectname) %(refname)', ...names]);
  const lines = output.split('\n').map((line) => line.split(' '));
  // A pattern also finds the names below it, so the whole name is compared.
  const found = names.flatMap((full) => lines.filter((line) => line[1] === full));
  const tip = found[0]?.[0];
  // A branch always points to a commit, so there is nothing left to look up.
  return tip ? { id: tip + steps, isCommit: !steps } : { id: ref, isCommit: false };
}

/** The full sha of a commit, or null when the name does not point to one. */
export async function findCommit(root: string, ref: string): Promise<string | null> {
  const { id, isCommit } = await branchFirst(root, ref);
  if (isCommit) return id;
  const args = ['rev-parse', '--verify', '--quiet', '--end-of-options', `${id}^{commit}`];
  return (await gitMaybe(root, args))?.trim() || null;
}

/** The branch HEAD is on, or '' when detached. Works before the first commit. */
export async function currentBranch(root: string): Promise<string> {
  const ref = (await gitMaybe(root, ['symbolic-ref', '--quiet', 'HEAD']))?.trim() ?? '';
  return ref.replace(/^refs\/heads\//, '');
}

export async function defaultBase(root: string): Promise<string> {
  const originHead = (
    await gitMaybe(root, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
  )?.trim();
  if (originHead && (await findCommit(root, originHead))) {
    return originHead.replace(/^refs\/remotes\//, '');
  }
  const known = await branches(root);
  const names = ['main', 'master', 'develop'];
  for (const name of names) if (known.some((b) => !b.remote && b.name === name)) return name;
  // A clone may have no copy of its own of the main branch.
  for (const name of names) {
    const there = known.find((b) => b.remote && b.name.endsWith(`/${name}`));
    if (there && there.name.split('/').length === 2) return there.name;
  }
  return (await currentBranch(root)) || (known[0]?.name ?? '');
}

async function branches(root: string): Promise<RefList['branches']> {
  const format = '%(refname)%00%(objectname)%00%(HEAD)%00%(symref)';
  const output = await git(root, [
    'for-each-ref',
    `--format=${format}`,
    'refs/heads',
    'refs/remotes',
  ]);
  return output
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\0'))
    .filter(([, , , symref]) => !symref) // origin/HEAD only points at another branch
    .map(([name = '', sha = '', head]) => ({
      name: name.replace(/^refs\/(heads|remotes)\//, ''),
      sha,
      current: head === '*',
      remote: name.startsWith('refs/remotes/'),
    }));
}

async function commits(root: string): Promise<RefList['commits']> {
  if (!(await findCommit(root, 'HEAD'))) return [];
  const values = await gitFields(root, [
    'log',
    `--max-count=${COMMIT_LIMIT}`,
    '-z',
    '--no-show-signature',
    '--format=%H%x00%s%x00%an%x00%aI',
    'HEAD',
    '--',
  ]);
  const list: RefList['commits'] = [];
  for (let i = 0; i + 3 < values.length; i += 4) {
    const [sha = '', subject = '', author = '', date = ''] = values.slice(i, i + 4);
    list.push({ sha, subject, author, date });
  }
  return list;
}

/** When branches were last fetched, by anyone. Undefined when never, or when the last try failed. */
async function lastFetchedAt(root: string): Promise<string | undefined> {
  const args = ['rev-parse', '--path-format=absolute', '--git-path', 'FETCH_HEAD'];
  const path = (await git(root, args)).replace(/\r?\n$/, '');
  const info = await stat(path).catch(() => null);
  // git empties the file first, and fills it when the fetch worked.
  return info?.size ? info.mtime.toISOString() : undefined;
}

export async function listRefs(root: string): Promise<RefList> {
  const fetched = await lastFetchedAt(root);
  return {
    branches: await branches(root),
    commits: await commits(root),
    defaultBase: await defaultBase(root),
    ...(fetched ? { lastFetchedAt: fetched } : {}),
  };
}
