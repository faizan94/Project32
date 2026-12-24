import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FileSource } from '@p32/core';
import pLimit from 'p-limit';
import { isMapped, MAX_BYTES } from './filter.ts';
import { compareText } from './sort.ts';

/**
 * Reads the files in a folder on disk. Which files belong to the project is decided
 * by the caller, so the map and the change list always cover the same files.
 */
export function createDiskSource(root: string, listFiles: () => Promise<string[]>): FileSource {
  return {
    async list() {
      const limit = pLimit(32);
      const paths = [...new Set(await listFiles())].filter(isMapped).sort(compareText);
      const small = await limit.map(paths, (path) => isSmallFile(join(root, path)));
      return paths.filter((_, index) => small[index]);
    },
    read: (path) => readFile(join(root, path), 'utf8'),
  };
}

/** False for links, big files, and files git still lists after they were deleted. */
async function isSmallFile(fullPath: string): Promise<boolean> {
  try {
    const info = await lstat(fullPath);
    return info.isFile() && info.size <= MAX_BYTES;
  } catch {
    return false;
  }
}
