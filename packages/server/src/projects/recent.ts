import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { RecentProject } from '@p32/core';
import { DATA_DIR } from '@p32/core';

const KEPT = 12;

/** Folders opened before. Kept in the person's home folder, never inside a project. */
export function createRecent(file = join(homedir(), DATA_DIR, 'recent.json')) {
  async function list(): Promise<RecentProject[]> {
    try {
      const found: unknown = JSON.parse(await readFile(file, 'utf8'));
      if (!Array.isArray(found)) return [];
      return found.filter(
        (item): item is RecentProject =>
          typeof item?.root === 'string' &&
          typeof item?.name === 'string' &&
          typeof item?.openedAt === 'string',
      );
    } catch {
      // No list yet, or one that cannot be read. Both mean: nothing recent.
      return [];
    }
  }

  async function add(root: string, at = new Date()): Promise<RecentProject[]> {
    const same = (a: string, b: string): boolean =>
      process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
    const rest = (await list()).filter((item) => !same(item.root, root));
    const next = [{ root, name: basename(root) || root, openedAt: at.toISOString() }, ...rest];
    const kept = next.slice(0, KEPT);
    await mkdir(dirname(file), { recursive: true });
    // In one move, so another server never reads half a list.
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(kept, null, 2));
    await rename(temp, file);
    return kept;
  }

  return { list, add };
}
export type Recent = ReturnType<typeof createRecent>;
