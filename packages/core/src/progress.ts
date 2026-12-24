import { ownValue } from './by-path.ts';
import type { FileChange } from './change.ts';
import type { Review, ReviewProgress } from './review.ts';

/**
 * Where a review stands.
 * fingerprints holds the current content hash of each changed file at head.
 * A verdict given on older content does not count.
 */
export function reviewProgress(
  review: Review,
  files: FileChange[],
  fingerprints: Record<string, string>,
): ReviewProgress {
  const progress: ReviewProgress = {
    total: files.length,
    ok: 0,
    concern: 0,
    stale: [],
    open: [],
    canApprove: false,
  };
  for (const file of files) {
    const verdict = ownValue(review.files, file.path);
    if (!verdict) {
      progress.open.push(file.path);
    } else if (verdict.fingerprint !== (ownValue(fingerprints, file.path) ?? '')) {
      progress.stale.push(file.path);
      progress.open.push(file.path);
    } else if (verdict.verdict === 'ok') {
      progress.ok += 1;
    } else {
      progress.concern += 1;
    }
  }
  progress.canApprove = progress.total > 0 && progress.open.length === 0 && progress.concern === 0;
  return progress;
}

export type SettleState = 'none' | 'open' | 'stale' | 'concern' | 'ok';

/** How settled a set of changed files is. The worst state wins. */
export function settleState(
  paths: string[],
  review: Review,
  progress: ReviewProgress,
): SettleState {
  if (paths.length === 0) return 'none';
  if (paths.some((path) => progress.stale.includes(path))) return 'stale';
  if (paths.some((path) => progress.open.includes(path))) return 'open';
  if (paths.some((path) => ownValue(review.files, path)?.verdict === 'concern')) return 'concern';
  return 'ok';
}

export function reviewState(review: Review): 'open' | 'approved' | 'rejected' {
  return review.approval?.verdict ?? 'open';
}
