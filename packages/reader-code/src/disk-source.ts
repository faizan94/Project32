import { execFile } from 'node:child_process';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { promisify } from 'node:util';
import type { FileSource } from '@p32/core';
import pLimit from 'p-limit';
import { isMapped, MAX_BYTES } from './filter.ts';
import { compareText } from './sort.ts';

/** Skipped in a plain folder, where no .gitignore tells us what is build output. */
const BUILD_FOLDER = 'build';

const run = promisify(execFile);

/** Lists and reads the files in a folder on disk. */
export function createDiskSource(root: string): FileSource {
  return {
    async list() {
      const found = (await listWithGit(root)) ?? (await walk(root));
      const limit = pLimit(32);
      const paths = [...new Set(found)].filter(isMapped).sort(compareText);
      const small = await limit.map(paths, (path) => isSmallFile(join(root, path)));
      return paths.filter((_, index) => small[index]);
    },
    read: (path) => readFile(join(root, path), 'utf8'),
  };
}

/** Returns null when the folder is not in a git repo or git is not installed. */
async function listWithGit(root: string): Promise<string[] | null> {
  try {
    const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
    const { stdout } = await run('git', args, { cwd: root, maxBuffer: 256 * 1024 * 1024 });
    return stdout.split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

async function walk(root: string, folder = ''): Promise<string[]> {
  const entries = await readdir(join(root, folder), { withFileTypes: true });
  const paths: string[] = [];
  for (const entry of entries) {
    const path = posix.join(folder, entry.name);
    if (entry.isFile()) paths.push(path);
    else if (entry.isDirectory() && isWalked(entry.name)) paths.push(...(await walk(root, path)));
  }
  return paths;
}

const isWalked = (folder: string): boolean =>
  !folder.startsWith('.') && folder !== BUILD_FOLDER && isMapped(`${folder}/file`);

/** False for links, big files, and files git still lists after they were deleted. */
async function isSmallFile(fullPath: string): Promise<boolean> {
  try {
    const info = await lstat(fullPath);
    return info.isFile() && info.size <= MAX_BYTES;
  } catch {
    return false;
  }
}
