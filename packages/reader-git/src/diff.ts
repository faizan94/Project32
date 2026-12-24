import { copyFile, mkdtemp, mkdir, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { FileChange } from '@p32/core';
import { fields, git, type Env } from './run.ts';

const DIFF_ARGS = [
  'diff',
  '--raw',
  '--numstat',
  '-z',
  '-M',
  '-l0', // no limit on rename detection, or big moves show as remove plus add
  '--relative',
  '--no-ext-diff',
  '--no-textconv',
  '--no-color',
  '--diff-algorithm=myers',
  '--ignore-submodules=dirty',
];

const STATUS: Record<string, FileChange['status']> = {
  A: 'added',
  C: 'added',
  D: 'removed',
  R: 'renamed',
};

/** Parses `git diff --raw --numstat -z`: all raw records first, then all numstat records. */
function parseDiff(output: string): FileChange[] {
  const tokens = fields(output);
  const changes = new Map<string, FileChange>();
  let i = 0;

  // Raw: ":modes shas STATUS", path. Renames and copies have old path, new path.
  while (tokens[i]?.startsWith(':')) {
    const letter = tokens[i++]!.split(' ')[4]![0]!;
    const twoPaths = letter === 'R' || letter === 'C';
    const oldPath = twoPaths ? tokens[i++] : undefined;
    const path = tokens[i++]!;
    const status = STATUS[letter] ?? 'modified';
    changes.set(path, {
      path,
      ...(status === 'renamed' ? { oldPath } : {}),
      status,
      additions: 0,
      deletions: 0,
      binary: false,
    });
  }

  // Numstat: "added\tdeleted\tpath". Renames leave path empty, then old path, new path.
  while (i < tokens.length) {
    const [added = '', deleted = '', ...rest] = tokens[i++]!.split('\t');
    let path = rest.join('\t');
    if (path === '') {
      i++;
      path = tokens[i++]!;
    }
    const change = changes.get(path);
    if (!change) continue;
    change.binary = added === '-';
    change.additions = change.binary ? 0 : Number(added);
    change.deletions = change.binary ? 0 : Number(deleted);
  }

  return [...changes.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

export async function diffCommits(root: string, base: string, head: string): Promise<FileChange[]> {
  return parseDiff(await git(root, [...DIFF_ARGS, base, head, '--']));
}

/**
 * Compares a commit with the files on disk. The disk state is staged into a throwaway
 * index and object folder, so untracked files and unstaged moves are seen, and the
 * repo itself is never written to.
 */
export async function diffWorktree(root: string, base: string): Promise<FileChange[]> {
  const temp = await mkdtemp(join(tmpdir(), 'p32-index-'));
  try {
    const [index = '', objects = ''] = (
      await git(root, [
        'rev-parse',
        '--path-format=absolute',
        '--git-path',
        'index',
        '--git-path',
        'objects',
      ])
    ).split('\n');
    const env: Env = {
      GIT_INDEX_FILE: join(temp, 'index'),
      GIT_OBJECT_DIRECTORY: join(temp, 'objects'),
      GIT_ALTERNATE_OBJECT_DIRECTORIES: [objects, process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES]
        .filter(Boolean)
        .join(delimiter),
    };
    await mkdir(join(temp, 'objects'));
    await copyIndex(index, join(temp, 'index'));

    // No path here: with one, git fails when nothing is tracked yet.
    await git(root, ['add', '-u'], { env });
    const untracked = fields(
      await git(root, ['ls-files', '-z', '--others', '--exclude-standard'], { env }),
    ).filter((path) => !path.endsWith('/')); // a folder here is another repo, not a file
    await git(root, ['update-index', '--add', '-z', '--stdin'], {
      env,
      input: untracked.map((path) => `${path}\0`).join(''),
    });

    return parseDiff(await git(root, [...DIFF_ARGS, '--cached', base, '--'], { env }));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function copyIndex(from: string, to: string): Promise<void> {
  const info = await stat(from).catch(() => null);
  if (!info) return; // nothing was ever staged
  await copyFile(from, to);
  // git rehashes files that are not older than the index, so the copy must not look newer.
  const time = Math.floor(info.mtimeMs / 1000) - 1;
  await utimes(to, time, time);
}
