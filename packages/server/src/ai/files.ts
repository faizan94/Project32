import type { FileChange } from '@p32/core';

// Changed lines per request. A bigger change is read in several passes.
const BATCH_LINES = 1500;

/** Splits changed files into groups small enough for one request each. */
export function batches(files: FileChange[], limit = BATCH_LINES): FileChange[][] {
  const out: FileChange[][] = [];
  let current: FileChange[] = [];
  let size = 0;
  for (const file of files) {
    const lines = file.additions + file.deletions + 1;
    if (current.length > 0 && size + lines > limit) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(file);
    size += lines;
  }
  if (current.length > 0) out.push(current);
  return out;
}

/**
 * The changed file the AI meant. It often writes "roles.ts:2" or only the file name.
 * A name that fits more than one file fits none: a finding must never land on the wrong file.
 */
export function findPath(paths: string[], given: string): string | null {
  const wanted = given
    .trim()
    .replace(/^[ab]\//, '')
    .replace(/\s*[:#(]L?\d[\d,:\-L ]*\)?$/, '');
  if (paths.includes(wanted)) return wanted;
  const fits = paths.filter((path) => path.endsWith(`/${wanted}`));
  return fits.length === 1 ? (fits[0] ?? null) : null;
}
