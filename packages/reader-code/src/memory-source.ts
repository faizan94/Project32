import type { FileSource } from '@p32/core';

/** Test helper: files from an object, listed in the order they were added. */
export const memorySource = (files: Record<string, string>): FileSource => ({
  list: async () => Object.keys(files),
  read: async (path) => files[path]!,
});
