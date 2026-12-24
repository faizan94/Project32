import type { RefList } from '@p32/core';
import { fields, git, gitMaybe } from './run.ts';

const COMMIT_LIMIT = 50;

/** The full sha of a commit, or null when the name does not point to one. */
export async function findCommit(root: string, ref: string): Promise<string | null> {
  const args = ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`];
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
  for (const name of ['main', 'master', 'develop']) {
    if (await findCommit(root, `refs/heads/${name}`)) return name;
  }
  return currentBranch(root);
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
  const output = await git(root, [
    'log',
    `--max-count=${COMMIT_LIMIT}`,
    '-z',
    '--no-show-signature',
    '--format=%H%x00%s%x00%an%x00%aI',
    'HEAD',
    '--',
  ]);
  const values = fields(output);
  const list: RefList['commits'] = [];
  for (let i = 0; i + 3 < values.length; i += 4) {
    const [sha = '', subject = '', author = '', date = ''] = values.slice(i, i + 4);
    list.push({ sha, subject, author, date });
  }
  return list;
}

export async function listRefs(root: string): Promise<RefList> {
  return {
    branches: await branches(root),
    commits: await commits(root),
    defaultBase: await defaultBase(root),
  };
}
