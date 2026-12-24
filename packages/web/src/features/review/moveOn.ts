import type { Review, ReviewState, VerdictRequest } from '@p32/core';
import { nextPath } from './review.ts';

/** The next file to look at after a verdict. null when the person is not on it, or all are done. */
export function whereNext(
  settled: string[],
  onScreen: string[],
  all: string[],
  open: string[],
): string | null {
  // A verdict on one row of a folder leaves the person in that folder.
  const isDone = onScreen.length > 0 && onScreen.every((path) => settled.includes(path));
  if (!isDone || open.length === 0) return null;
  const last = all.findLast((path) => settled.includes(path));
  return nextPath(all, last, open);
}

/**
 * What to send to take a verdict back. A verdict from before comes back when the code is still
 * the same. One on older code cannot, so then the file has no verdict.
 */
export function undoRequests(
  paths: string[],
  before: Review,
  { fingerprints }: ReviewState,
): VerdictRequest[] {
  const requests: VerdictRequest[] = [{ paths, verdict: null }];
  for (const path of paths) {
    const old = before.files[path];
    const now = fingerprints[path];
    if (!old || now === undefined || old.fingerprint !== now) continue;
    const { verdict, comment } = old;
    requests.push({ paths: [path], verdict, comment, fingerprints: { [path]: now } });
  }
  return requests;
}
