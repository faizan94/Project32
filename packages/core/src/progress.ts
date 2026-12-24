import { EMPTY, WORKTREE, type FileChange, type RefInfo } from './change.ts';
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
    const verdict = review.files[file.path];
    if (!verdict) {
      progress.open.push(file.path);
    } else if (verdict.fingerprint !== (fingerprints[file.path] ?? '')) {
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
  if (paths.some((path) => review.files[path]?.verdict === 'concern')) return 'concern';
  return 'ok';
}

export function reviewState(review: Review): 'open' | 'approved' | 'rejected' {
  return review.approval?.verdict ?? 'open';
}

/** A commit id cut to ten characters. Any words after it are kept. */
const short = (sha: string): string => sha.replace(/^[0-9a-f]{40}/, (full) => full.slice(0, 10));

const point = (ref: RefInfo): string =>
  ref.sha === WORKTREE
    ? 'the files on disk'
    : ref.ref === ref.sha
      ? short(ref.sha)
      : `${ref.ref} (${short(ref.sha)})`;

/** The approval record as a document the person can keep or share. */
export function reviewRecord(
  review: Review,
  files: FileChange[],
  progress: ReviewProgress,
): string {
  const out: string[] = [];
  out.push(`# Review record: ${review.title}`, '');
  out.push(`- State: ${reviewState(review)}`);
  out.push(
    review.base.ref === EMPTY
      ? `- Reviewed: everything in ${point(review.head)}`
      : `- Compared: ${point(review.base)} to ${point(review.head)}`,
  );
  out.push(`- Started by ${review.author || 'unknown'} on ${review.createdAt}`);
  if (review.approval) {
    const a = review.approval;
    const verb = a.verdict === 'approved' ? 'Approved' : 'Rejected';
    out.push(`- ${verb} by ${a.by || 'unknown'} on ${a.at}, commit ${short(a.headSha)}`);
    if (a.note) out.push(`- Note: ${a.note}`);
  }
  out.push('', '## Intent', '', review.intent || '(none given)', '');
  out.push(
    '## Files',
    '',
    `${progress.ok} ok, ${progress.concern} with concerns, ${progress.open.length} open of ${progress.total}.`,
    '',
  );
  out.push('| File | Change | Verdict | Comment |', '|---|---|---|---|');
  for (const file of files) {
    const verdict = review.files[file.path];
    const state = !verdict
      ? 'open'
      : progress.stale.includes(file.path)
        ? 'stale'
        : verdict.verdict;
    const comment = (verdict?.comment ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    out.push(
      `| ${file.path} | ${file.status} +${file.additions} -${file.deletions} | ${state} | ${comment} |`,
    );
  }
  out.push('', '## What was looked at', '');
  for (const event of review.log) {
    const about = [event.target, event.detail].filter(Boolean).join(': ');
    out.push(`- ${event.at} ${event.by || 'unknown'} ${event.type}${about ? ' ' + about : ''}`);
  }
  return out.join('\n') + '\n';
}
