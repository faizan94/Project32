import { fields, git } from './run.ts';

export interface TreeEntry {
  /** blob for files, link for symlinks, commit for submodules, tree for folders. */
  type: string;
  sha: string;
  /** Git file mode, such as 100644, or 100755 for a program. */
  mode: string;
  path: string;
}

/** Entries of a commit, with paths relative to root. */
export async function lsTree(root: string, args: string[]): Promise<TreeEntry[]> {
  const output = await git(root, ['ls-tree', '-z', ...args]);
  return fields(output).map((record) => {
    const tab = record.indexOf('\t');
    const [mode = '', type = '', sha = ''] = record.slice(0, tab).split(' ');
    // A symlink is stored as a blob holding its target path. It is not a file to read.
    return { type: mode === '120000' ? 'link' : type, sha, mode, path: record.slice(tab + 1) };
  });
}
