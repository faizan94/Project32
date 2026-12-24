import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { copyIndex, stage } from './disk.ts';
import { findCommit } from './refs.ts';
import { git, gitFields, historyOf, keepHistoryIn, type Env } from './run.ts';
import { PRODUCT } from '@p32/core';

/** Left out of a plain folder's snapshots. The folder's own .gitignore files count too. */
const NOT_SNAPSHOT = ['node_modules/', '.venv/', '__pycache__/'];

/**
 * A .gitattributes file in the folder can make git change line endings or run a filter on the
 * way in. These win over it, so a snapshot holds exactly the bytes on disk.
 */
const ATTRIBUTES = '* -text -ident -filter !working-tree-encoding\n';

/** Looks at a finished snapshot before it is saved. Throws to refuse it. */
export type SnapshotCheck = (sha: string) => Promise<void>;

/**
 * Opens the history a plain folder keeps in `dir`, or starts it.
 * `leaveOut` holds more .gitignore lines for files that are not part of the folder's own.
 */
export async function openHistory(root: string, dir: string, leaveOut: string[]): Promise<void> {
  keepHistoryIn(root, dir);
  await mkdir(join(dir, 'info'), { recursive: true });
  const itself = `/${relative(root, dir).replaceAll('\\', '/')}/`;
  const lines = [itself, ...leaveOut, ...NOT_SNAPSHOT];
  // Written on every start, because older versions had other lines here.
  await writeFile(join(dir, 'info', 'exclude'), `${lines.join('\n')}\n`);
  await writeFile(join(dir, 'info', 'attributes'), ATTRIBUTES);
  if (await findCommit(root, 'HEAD').catch(() => null)) return repair(root, dir);
  // No template: it could bring in hooks.
  await git(root, ['init', '--quiet', '--template=', '--initial-branch=snapshots']);
  const tree = await git(root, ['hash-object', '-w', '-t', 'tree', '--stdin']);
  await addCommit(root, tree.trim(), 'Empty folder', 'p32');
}

/** Only one server runs per folder, so whatever is left here comes from a crash. */
async function repair(root: string, dir: string): Promise<void> {
  const left = (await readdir(dir)).filter((name) => name.startsWith('stage-'));
  for (const name of [...left, 'index.lock', 'HEAD.lock', 'refs/heads/snapshots.lock']) {
    await rm(join(dir, name), { recursive: true, force: true });
  }
  // Older versions saved a repo inside the folder as a pointer. Its files are read one by one now.
  const pointers = (await gitFields(root, ['ls-files', '-z', '--stage']))
    .filter((record) => record.startsWith('160000 '))
    .map((record) => record.slice(record.indexOf('\t') + 1));
  if (pointers.length > 0) {
    const input = pointers.map((path) => `${path}\0`).join('');
    await git(root, ['update-index', '--force-remove', '-z', '--stdin'], { input });
  }
}

/** Adds a commit on top of the last snapshot. */
async function addCommit(
  root: string,
  tree: string,
  note: string,
  by: string,
  check?: SnapshotCheck,
): Promise<string> {
  const parent = await findCommit(root, 'HEAD');
  const who = ['-c', `user.name=${by || PRODUCT.id}`, '-c', `user.email=${PRODUCT.id}@localhost`];
  const onTop = parent ? ['-p', parent] : [];
  const sha = (await git(root, [...who, 'commit-tree', ...onTop, '-m', note, tree])).trim();
  await check?.(sha);
  // The old value is given too, so two saves can never overwrite each other.
  await git(root, ['update-ref', 'HEAD', sha, parent ?? '']);
  return sha;
}

export async function saveSnapshot(
  root: string,
  note: string,
  by: string,
  check?: SnapshotCheck,
): Promise<string> {
  const dir = historyOf(root);
  if (!dir) throw new Error('Snapshots are only for folders without git.');
  // Next to the real index, so it can take its place in one move.
  const temp = await mkdtemp(join(dir, 'stage-'));
  try {
    const index = join(temp, 'index');
    const env: Env = { GIT_INDEX_FILE: index };
    await copyIndex(join(dir, 'index'), index);
    const [first] = (await stage(root, env)).blocked;
    if (first)
      throw new Error(`Cannot save ${first.path}. ${first.reason} Or add it to .gitignore.`);
    const tree = (await git(root, ['write-tree'], { env })).trim();
    const sha = await addCommit(root, tree, note.trim() || 'Snapshot', by, check);
    // An empty folder has no index.
    if (existsSync(index)) await rename(index, join(dir, 'index'));
    return sha;
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
