import type { FileSource } from '@p32/core';
import { BlobReader } from './blobs.ts';
import { lsTree } from './tree.ts';

export interface GitFileSource extends FileSource {
  /** Ends the background git process. It also ends by itself when idle. */
  close(): Promise<void>;
}

/** Files as they are at one commit. The commit is fixed on first use. */
export function commitSource(root: string, resolveRef: () => Promise<string>): GitFileSource {
  const blobs = new BlobReader(root);
  let files: Promise<Map<string, string>> | undefined;

  const load = () =>
    (files ??= resolveRef()
      .then((sha) => lsTree(root, ['-r', sha]))
      .then(
        (entries) => new Map(entries.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha])),
      ));

  return {
    async list() {
      return [...(await load()).keys()].sort();
    },
    async read(path) {
      const sha = (await load()).get(path);
      if (!sha) throw new Error(`File not found in commit: ${path}`);
      return (await blobs.read(sha)).toString('utf8');
    },
    close: () => blobs.close(),
  };
}
