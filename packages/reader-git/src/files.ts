import { lstat, readFile, readlink } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { git } from './run.ts';
import { lsTree, type TreeEntry } from './tree.ts';

/** The file or submodule at a path in a commit, or null. */
export async function entryAt(root: string, sha: string, path: string): Promise<TreeEntry | null> {
  if (!safePath(root, path)) return null;
  const entries = await lsTree(root, [sha, '--', path]);
  return entries.find((e) => e.path === path && e.type !== 'tree') ?? null;
}

/** The full path on disk, or null when the path leaves the project or enters .git. */
function safePath(root: string, path: string): string | null {
  if (path === '' || isAbsolute(path)) return null;
  const full = resolve(root, path);
  const inside = relative(resolve(root), full);
  const parts = inside.split(sep);
  if (isAbsolute(inside) || parts[0] === '..') return null;
  return parts.some((part) => part.toLowerCase() === '.git') ? null : full;
}

async function statDisk(root: string, path: string) {
  const full = safePath(root, path);
  const info = full ? await lstat(full).catch(missing) : null;
  return full && info ? { full, info } : null;
}

function missing(error: NodeJS.ErrnoException): null {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
  throw error;
}

export async function readDisk(root: string, path: string): Promise<string | null> {
  const file = await statDisk(root, path);
  // git stores a link as its target, so read it that way and never follow it.
  if (file?.info.isSymbolicLink()) return readlink(file.full);
  return file?.info.isFile() ? readFile(file.full, 'utf8') : null;
}

export async function hashDisk(root: string, path: string): Promise<string> {
  const file = await statDisk(root, path);
  if (!file) return '';
  if (file.info.isSymbolicLink()) {
    const input = await readlink(file.full);
    return (await git(root, ['hash-object', '--stdin'], { input })).trim();
  }
  if (file.info.isFile()) return (await git(root, ['hash-object', '--', path])).trim();
  // A submodule is a folder with its own .git; its version is its current commit.
  const isRepo = await lstat(join(file.full, '.git')).catch(missing);
  return isRepo ? (await git(file.full, ['rev-parse', 'HEAD'])).trim() : '';
}

/** hashDisk for many paths. Plain files share one git call, which matters on Windows. */
export async function hashDiskMany(root: string, paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const plain: string[] = [];
  for (const path of paths) {
    const file = await statDisk(root, path);
    // Names with a line break cannot go through --stdin-paths.
    if (file?.info.isFile() && !path.includes('\n')) plain.push(path);
    else out[path] = await hashDisk(root, path);
  }
  if (plain.length > 0) {
    const input = plain.map((path) => `${path}\n`).join('');
    const hashes = (await git(root, ['hash-object', '--stdin-paths'], { input }))
      .trim()
      .split('\n');
    plain.forEach((path, i) => (out[path] = hashes[i]?.trim() ?? ''));
  }
  return out;
}
