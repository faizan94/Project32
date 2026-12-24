import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { EMPTY, WORKTREE, pullRequestRef, type FileChange, type RefList } from '@p32/core';
import { copyTo } from './copy.ts';
import { compareCommits, compareDisk, patchText, type Comparison } from './diff.ts';
import { diskEntries, diskFiles, withStagedDisk, type DiskEntry } from './disk.ts';
import { blobText, diskText, entryAt, readDisk, type FileText } from './files.ts';
import { openHistory, saveSnapshot, type SnapshotCheck } from './history.ts';
import { branchesOf, fetchFrom, remotes } from './fetch.ts';
import { currentBranch, defaultBase, findCommit, listRefs } from './refs.ts';
import { LOOSE_PATHS, alsoReadObjects, git, gitMaybe, keepNoHistory, historyOf } from './run.ts';
import { commitSource, type GitFileSource } from './source.ts';

export type { Comparison, DiskEntry, FileText, GitFileSource, SnapshotCheck };
export { insidePath } from './files.ts';

export interface Git {
  /** False when git keeps nothing of this folder: no repo, or a bigger repo that ignores it. */
  isRepo(): Promise<boolean>;
  info(): Promise<{ branch: string; headSha: string; user: string }>;
  refs(): Promise<RefList>;
  resolve(ref: string): Promise<string>;
  mergeBase(a: string, b: string): Promise<string>;
  /** Files at a commit. For the disk, see diskFiles. */
  source(ref: string): GitFileSource;
  /** Every file on disk that is part of the project. Ignored files are left out. */
  diskFiles(): Promise<string[]>;
  /**
   * What changed, and the content id of each changed file, read in one go.
   * With `path`, a comparison with the disk also holds that file's text from the same moment.
   */
  compare(base: string, head: string, path?: string): Promise<Comparison>;
  /** The text of a content id from a comparison. Null when it is not a file. */
  textOf(content: string): Promise<FileText | null>;
  /** The text of a file on disk, or null when it is not that content (any more). */
  diskText(path: string, content: string): Promise<FileText | null>;
  /** What on disk differs from the last commit or may do so. Equal answers mean equal files. */
  diskEntries(): Promise<DiskEntry[]>;
  fileAt(ref: string, path: string): Promise<string | null>;
  /**
   * Writes every file of a commit, or of the disk as it is now, into the empty folder `dir`.
   * Links become plain files. Nothing in the project or its repo changes.
   */
  copyTo(ref: string, dir: string): Promise<void>;
  /**
   * Who wrote the commits between two points, sorted, each once. Files that are only on disk have
   * no author yet. Empty in a plain folder: a snapshot says who saved it, not who wrote it.
   */
  authors(base: string, head: string): Promise<string[]>;
  /** Unified diff text for the given changed files. */
  patch(base: string, head: string, files: FileChange[]): Promise<string>;
  /**
   * Gets new branches from every remote and drops the ones deleted there. Never asks for a
   * password. Answers with what went wrong when only some remotes worked.
   */
  fetchBranches(): Promise<string[]>;
  /** `note` says so when the base is not simply the point where the branch left. */
  fetchPullRequest(number: number): Promise<{ base: string; head: string; note?: string }>;
  /**
   * Saves every file as it is now. Only for a folder history made by createFolderHistory.
   * The snapshot is built first, then given to `check`. When that throws, nothing is saved.
   */
  snapshot(note: string, by: string, check?: SnapshotCheck): Promise<string>;
}

/**
 * Git for a folder that is not a repo. Its history is kept in `dir`, away from the
 * folder's own files, so the folder never becomes a repo. Each snapshot is one commit.
 * `leaveOut` holds .gitignore lines for files that are not the folder's own.
 */
export async function createFolderHistory(
  root: string,
  dir: string,
  leaveOut: string[] = [],
): Promise<Git> {
  await openHistory(root, dir, leaveOut);
  return gitFor(root);
}

/** Lets git for a repo also read snapshots made before the folder became a repo. */
export function readOldHistory(root: string, dir: string): void {
  alsoReadObjects(root, join(dir, 'objects'));
}

/** The commit on `branch` that merged `head`, given as the commit just before it. */
async function mergeOf(
  root: string,
  head: string,
  branch: string,
): Promise<{ before: string } | null> {
  const args = ['rev-list', '--first-parent', '--merges', '--parents', `${head}..${branch}`];
  for (const line of (await git(root, args)).trim().split('\n').reverse()) {
    const [, before, ...others] = line.split(' ');
    if (before && others.includes(head)) return { before };
  }
  return null;
}

/** Git for one project folder. All paths are relative to it, with forward slashes. */
export function createGit(root: string): Git {
  // The folder may have been opened as a plain one before, and be a repo by now.
  keepNoHistory(root);
  return gitFor(root);
}

function gitFor(root: string): Git {
  let nothing: Promise<string> | undefined;
  /** The id git gives to a tree with no files. Git knows it without it being stored. */
  const emptyTree = (): Promise<string> =>
    (nothing ??= git(root, ['hash-object', '-t', 'tree', '--stdin'], { input: '' }).then((out) =>
      out.trim(),
    ));

  /** Full ids that were found before. A commit never changes, so git is asked once for each. */
  const known = new Set<string>();

  async function resolve(ref: string): Promise<string> {
    if (known.has(ref)) return ref;
    if (ref === EMPTY || ref === (await emptyTree())) return emptyTree();
    const sha = await findCommit(root, ref);
    if (!sha) throw new Error(`Unknown ref: ${ref}`);
    known.add(sha);
    return sha;
  }

  async function mergeBase(a: string, b: string): Promise<string> {
    // Nothing is the start of everything.
    const from = await resolve(a);
    if (from === (await emptyTree())) return from;
    const output = await gitMaybe(root, ['merge-base', from, await resolve(b)]);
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
        if ((await git(root, ['rev-parse', '--is-inside-work-tree'])).trim() !== 'true')
          return false;
      } catch (error) {
        const { code, message } = error as NodeJS.ErrnoException;
        // Any other failure is a problem to show. Guessing "no" would hide a real repo.
        const none = message.includes('not a git repository (or any');
        if (none || (code === 'ENOENT' && !existsSync(root))) return false;
        throw error;
      }
      const ignored = await gitMaybe(root, ['check-ignore', '--quiet', '.'], { env: LOOSE_PATHS });
      if (ignored === null) return true;
      return (await git(root, ['ls-files', '-z'])) !== '';
    },

    async info() {
      const [branch, headSha, user] = await Promise.all([
        currentBranch(root),
        findCommit(root, 'HEAD'),
        gitMaybe(root, ['config', 'user.name']),
      ]);
      return { branch, headSha: headSha ?? '', user: user?.trim() ?? '' };
    },

    diskFiles: () => diskFiles(root),
    diskEntries: () => diskEntries(root),

    async compare(base, head, path) {
      const from = await resolve(base);
      return head === WORKTREE
        ? compareDisk(root, from, path)
        : compareCommits(root, from, await resolve(head));
    },

    textOf: (content) => blobText(root, content),
    diskText: (path, content) => diskText(root, path, content),

    async fileAt(ref, path) {
      if (ref === WORKTREE) return readDisk(root, path);
      const entry = await entryAt(root, await resolve(ref), path);
      if (entry?.type !== 'blob') return null;
      return git(root, ['cat-file', 'blob', entry.sha]);
    },

    copyTo: async (ref, dir) => copyTo(root, ref === WORKTREE ? ref : await resolve(ref), dir),

    async authors(base, head) {
      if (historyOf(root)) return [];
      const from = await resolve(base);
      const to = head === WORKTREE ? await findCommit(root, 'HEAD') : await resolve(head);
      if (!to) return []; // a new repo without a commit
      const range = from === (await emptyTree()) ? [to] : [to, `^${from}`];
      const args = ['log', '--no-show-signature', '-z', '--format=%aN', ...range, '--', '.'];
      return [...new Set((await git(root, args)).split('\0').filter(Boolean))].sort();
    },

    async patch(base, head, files) {
      const from = await resolve(base);
      if (head !== WORKTREE) return patchText(root, [from, await resolve(head)], files);
      // Staged, so new files that git does not track yet are in it too.
      return withStagedDisk(root, ({ env }) => patchText(root, ['--cached', from], files, env));
    },

    snapshot: (note, by, check) => saveSnapshot(root, note, by, check),

    async fetchBranches() {
      const names = await remotes(root);
      if (names.length === 0)
        throw new Error('This folder has no remote, so there is nothing to fetch.');
      const problems: string[] = [];
      for (const [i, name] of names.entries()) {
        // Added to the first one, so git's own note of the fetch covers them all.
        const options = i === 0 ? ['--prune'] : ['--prune', '--append'];
        await fetchFrom(root, name, [branchesOf(name)], options).catch((error: Error) =>
          problems.push(error.message),
        );
      }
      if (problems.length === names.length) throw new Error(problems.join(' '));
      return problems;
    },

    async fetchPullRequest(number) {
      if (!Number.isSafeInteger(number) || number < 1) {
        throw new Error(`Not a pull request number: ${number}`);
      }
      if ((await gitMaybe(root, ['config', 'remote.origin.url'])) === null) {
        throw new Error('This repo has no "origin" remote, so pull requests cannot be fetched.');
      }
      const ref = pullRequestRef(number);
      // The branches are refreshed too: a stale base would add commits to the review.
      await fetchFrom(root, 'origin', [branchesOf('origin'), `+pull/${number}/head:${ref}`]);
      const name = await defaultBase(root);
      const base = (await findCommit(root, `refs/remotes/origin/${name}`))
        ? `origin/${name}`
        : name;
      const head = await resolve(ref);
      const from = await mergeBase(head, base);
      if (from !== head) return { base: from, head };
      // Already part of the base, so there is nothing left between the two.
      const merged = await mergeOf(root, head, await resolve(base));
      if (!merged) {
        throw new Error(
          `Pull request ${number} is already part of ${base}, and the commit that merged it was not found. Start a review between two commits instead.`,
        );
      }
      return {
        base: await mergeBase(head, merged.before),
        head,
        note: `Already merged into ${base}. It is compared with ${base} as it was before the merge.`,
      };
    },
  };
}
