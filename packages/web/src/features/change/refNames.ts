import { EMPTY, type RefList, type ReviewSummary, WORKTREE } from '@p32/core';
import { dateTime, day, shortSha } from '../../design/format.ts';

/** What is needed to name the two sides of a review for people. */
export interface RefContext {
  /** Project folder name. */
  project: string;
  plainFolder: boolean;
  /** Commits, or snapshots in a plain folder. */
  commits: RefList['commits'];
}

/** A name people can read for a branch, commit, snapshot, pull request or the files on disk. */
export function refName(ref: string, { plainFolder, commits }: RefContext): string {
  if (ref === WORKTREE) return 'Files on disk';
  if (ref === EMPTY) return 'Nothing';
  if (plainFolder) {
    const snapshot = commits.find((commit) => commit.sha === ref);
    if (!snapshot) return 'an earlier snapshot';
    return isApproval(snapshot) ? `the sign-off of ${day(snapshot.date)}` : snapshot.subject;
  }
  const pull = /^refs\/[^/]+\/pr-(\d+)$/.exec(ref);
  return pull ? `PR #${pull[1]}` : shortSha(ref);
}

type Snapshot = RefList['commits'][number];

/** The server saves a snapshot with this name when a review of a folder is approved. */
const APPROVED = 'Approved: ';
const isApproval = ({ subject }: Snapshot): boolean => subject.startsWith(APPROVED);

/** The last snapshot of a review that is still approved. A reopened one does not count. */
export function lastApproval(snapshots: Snapshot[], reviews: ReviewSummary[]): string | undefined {
  const approved = new Set(
    reviews.filter(({ state }) => state === 'approved').map(({ title }) => APPROVED + title),
  );
  return snapshots.find(({ subject }) => approved.has(subject))?.sha;
}

/** A choice for where a review of a folder starts. */
export function sinceLabel(snapshot: Snapshot, last: string | undefined): string {
  const date = dateTime(snapshot.date);
  if (snapshot.sha === last) return `Since the last sign-off (${date})`;
  if (isApproval(snapshot)) return `Since an earlier sign-off (${date})`;
  return `Since snapshot: ${snapshot.subject} (${date})`;
}

/** What a review looks at, in a few words. */
export function reviewScope(base: string, head: string, context: RefContext): string {
  if (base === EMPTY)
    return `Everything in ${head === WORKTREE ? context.project : refName(head, context)}`;
  if (context.plainFolder) return `Changes since ${refName(base, context)}`;
  return `${refName(head, context)} compared with ${refName(base, context)}`;
}

/** The line in the start window. Only our own words get a small first letter, never a branch. */
export function reviewLine(base: string, head: string, context: RefContext): string {
  const scope = reviewScope(base, head, context);
  const isOurs = base === EMPTY || context.plainFolder || head === WORKTREE;
  return `Review ${isOurs ? scope.charAt(0).toLowerCase() + scope.slice(1) : scope}.`;
}

/** A longer title would fill the list of changes. */
const TITLE_LENGTH = 80;

/** The title when the person writes none: their first sentence, or what is reviewed. */
export function defaultTitle(request: string, scope: string): string {
  const [first = ''] = request.trim().split(/\n|(?<=[.!?])\s/);
  const sentence = first.trim().replace(/\.$/, '');
  if (!sentence) return scope;
  if (sentence.length <= TITLE_LENGTH) return sentence;
  const cut = sentence.slice(0, TITLE_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(' ') + 1).trimEnd() || cut}...`;
}

/** The version a decision was made on. The server adds words when files were not committed. */
export function decidedVersion(headSha: string): string {
  if (headSha.startsWith('no commit yet')) return 'files on disk, no commit yet';
  return `commit ${shortSha(headSha)}`;
}
