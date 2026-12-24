import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { lstat, readFile, readlink, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { gitBytes, type Env } from './run.ts';
import { lsTree, type TreeEntry } from './tree.ts';
import { DATA_DIR } from '@p32/core';

/** The file or submodule at a path in a commit, or null. */
export async function entryAt(root: string, sha: string, path: string): Promise<TreeEntry | null> {
  if (!plainPath(root, path)) return null;
  const entries = await lsTree(root, [sha, '--', path]);
  return entries.find((e) => e.path === path && e.type !== 'tree') ?? null;
}

/** The content of a file, as text for the screen. */
export interface FileText {
  text: string;
  /** False when the file is not valid UTF-8, so two different files can give the same text. */
  exact: boolean;
  /** True when it is no text at all. Then `text` is empty. */
  binary?: true;
}

function asText(bytes: Buffer): FileText {
  // The same test as git: a zero byte near the start.
  if (bytes.subarray(0, 8000).includes(0)) return { text: '', exact: false, binary: true };
  return { text: bytes.toString('utf8'), exact: isUtf8(bytes) };
}

/** The text of a content id as a comparison gives it, or null when it is not a file. */
export async function blobText(root: string, content: string, env?: Env): Promise<FileText | null> {
  const [sha = '', mode] = content.split(':');
  if (!mode || mode === '160000') return null; // not known, or a submodule
  return asText(await gitBytes(root, ['cat-file', 'blob', sha], { env }));
}

/**
 * The text of a file on disk, but only if it still is the given content. Otherwise null.
 * Much faster than comparing again, and just as certain: the id is a hash of the content.
 */
export async function diskText(
  root: string,
  path: string,
  content: string,
): Promise<FileText | null> {
  const [sha = ''] = content.split(':');
  const bytes = await readDiskBytes(root, path).catch(() => null);
  if (!bytes) return null;
  const isIt = (data: Buffer): boolean =>
    createHash(sha.length === 64 ? 'sha256' : 'sha1')
      .update(`blob ${data.length}\0`)
      .update(data)
      .digest('hex') === sha;
  if (isIt(bytes)) return asText(bytes);
  // Git for Windows stores files without the Windows line ends.
  const unix = Buffer.from(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
  return isIt(unix) ? asText(unix) : null;
}

export async function readDisk(root: string, path: string): Promise<string | null> {
  return (await readDiskBytes(root, path))?.toString('utf8') ?? null;
}

async function readDiskBytes(root: string, path: string): Promise<Buffer | null> {
  const full = await insidePath(root, path);
  const info = full ? await lstat(full).catch(missing) : null;
  if (!full || !info) return null;
  // git stores a link as its target, so read it that way and never follow it.
  if (info.isSymbolicLink()) return Buffer.from(await readlink(full));
  return info.isFile() ? readFile(full) : null;
}

/**
 * The full path on disk, or null when it leads out of the project or into git's own data.
 * The text of the path is not enough: links and Windows short names (GIT~1) can point
 * somewhere else, so the real place on disk is checked too. The last part may be missing.
 */
export async function insidePath(root: string, path: string): Promise<string | null> {
  const full = plainPath(root, path);
  if (!full) return null;
  const info = await lstat(full).catch(missing);
  // A link itself is inside when its folder is. Where it points does not matter, it is not followed.
  let start = !info || info.isSymbolicLink() ? dirname(full) : full;
  let real = await realpath(start).catch(missing);
  while (!real && start !== dirname(start)) {
    start = dirname(start);
    real = await realpath(start).catch(missing);
  }
  const realRoot = await realpath(root).catch(missing);
  return real && realRoot && isOpen(relative(realRoot, real)) ? full : null;
}

/** The same check on the text of the path only. */
function plainPath(root: string, path: string): string | null {
  if (isAbsolute(path) || path.includes('\0')) return null;
  // On Windows a colon starts a drive or a second stream of a file.
  if (process.platform === 'win32' && path.includes(':')) return null;
  const full = resolve(root, path);
  const inside = relative(resolve(root), full);
  return inside !== '' && isOpen(inside) ? full : null;
}

/** False for a path that leaves the folder, or that is inside `.git` or the snapshots. */
function isOpen(inside: string): boolean {
  if (isAbsolute(inside)) return false;
  // Windows ignores case, and dots and spaces at the end of a name.
  const parts = inside.split(sep).map((part) => part.toLowerCase().replace(/(?!^)[. ]+$/, ''));
  if (inside.split(sep)[0] === '..' || parts.includes('.git')) return false;
  return !(parts[0] === DATA_DIR && parts[1] === 'history');
}

function missing(error: NodeJS.ErrnoException): null {
  if (['ENOENT', 'ENOTDIR', 'EINVAL'].includes(error.code ?? '')) return null;
  throw error;
}
