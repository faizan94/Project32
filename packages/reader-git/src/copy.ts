import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PRODUCT, WORKTREE } from '@p32/core';
import { prefixOf, withStagedDisk } from './disk.ts';
import { git, gitMaybe, type Env } from './run.ts';

/** The same files on every computer, whatever the person's git settings are. */
const PLAIN = [
  'core.autocrlf=false',
  // A link becomes a small text file, so it cannot lead out of the copy.
  'core.symlinks=false',
  'core.sparseCheckout=false',
  // Its watcher would keep the copy from being deleted.
  'core.fsmonitor=false',
].flatMap((setting) => ['-c', setting]);

/** Writes the files of a commit, or of the disk as it is now, into the empty folder `dir`. */
export async function copyTo(root: string, ref: string, dir: string): Promise<void> {
  if (ref !== WORKTREE) return writeTree(root, ref, dir);
  await withStagedDisk(root, async ({ env }) =>
    writeTree(root, (await git(root, ['write-tree'], { env })).trim(), dir, env),
  );
}

async function writeTree(root: string, commit: string, dir: string, env: Env = {}): Promise<void> {
  const prefix = (await prefixOf(root)).replace(/\/$/, '');
  // The project can be a folder inside a bigger repo. Only that folder is copied.
  const tree = await gitMaybe(
    root,
    [
      ...['rev-parse', '--verify', '--quiet', '--end-of-options'],
      prefix ? `${commit}:${prefix}` : `${commit}^{tree}`,
    ],
    { env },
  );
  if (!tree) return; // the folder did not exist in this commit
  const temp = await mkdtemp(join(tmpdir(), `${PRODUCT.id}-copy-index-`));
  try {
    const at = {
      cwd: dir,
      env: {
        ...env,
        GIT_DIR: (await git(root, ['rev-parse', '--absolute-git-dir'])).trim(),
        GIT_WORK_TREE: dir,
        GIT_INDEX_FILE: join(temp, 'index'),
      },
    };
    await git(root, [...PLAIN, 'read-tree', tree.trim()], at);
    await git(root, [...PLAIN, 'checkout-index', '--all'], at);
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
