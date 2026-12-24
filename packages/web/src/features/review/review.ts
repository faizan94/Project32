import {
  type DriftFinding,
  EMPTY,
  type RefList,
  type Review,
  type ReviewState,
  type ReviewSummary,
  settleState,
  type SettleState,
  WORKTREE,
  type ReviewProgress,
} from '@p32/core';
import { dateTime, day, shortSha } from '../../design/format.ts';
import { CHECKED, type Drawn, drawnKey, hasUnseen, isAllSeen } from '../../state/drawn.ts';
import type { Target } from '../../state/workspace.ts';

const FIT_ORDER = { beyond: 0, unclear: 1, fits: 2 };

/** Drift findings for some files, the worst first and then in the order of the files. */
export function findingsFor(findings: DriftFinding[], paths: string[]): DriftFinding[] {
  const place = new Map(paths.map((path, i) => [path, i]));
  return findings
    .filter((finding) => place.has(finding.path))
    .toSorted(
      (a, b) =>
        FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || (place.get(a.path) ?? 0) - (place.get(b.path) ?? 0),
    );
}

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
    return isApproval(snapshot) ? `the approval of ${day(snapshot.date)}` : snapshot.subject;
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
  if (snapshot.sha === last) return `Since the last approval (${date})`;
  if (isApproval(snapshot)) return `Since an earlier approval (${date})`;
  return `Since snapshot: ${snapshot.subject} (${date})`;
}

/** What a review looks at, in a few words. Also the title when the person writes none. */
export function reviewScope(base: string, head: string, context: RefContext): string {
  if (base === EMPTY)
    return `Everything in ${head === WORKTREE ? context.project : refName(head, context)}`;
  if (context.plainFolder) return `Changes since ${refName(base, context)}`;
  return `${refName(head, context)} compared with ${refName(base, context)}`;
}

/** The changed file that is open. A folder counts when only one file in it changed. */
export const openPathOf = (target: Target | null): string | undefined =>
  target?.kind === 'box' && target.changed.length === 1 ? target.changed[0]?.path : undefined;

/** The next file without a verdict after the current one, or just the next file when all have one. */
export function nextPath(paths: string[], current: string | undefined, open: string[]): string {
  const start = current ? paths.indexOf(current) + 1 : 0;
  const order = [...paths.slice(start), ...paths.slice(0, start)];
  return order.find((path) => open.includes(path)) ?? order[0] ?? '';
}

/** What still has to happen before the review can be approved. */
export function whyNot({ progress, baseMoved, review }: ReviewState): string {
  const { total, open, concern } = progress;
  if (baseMoved)
    return `${shortSha(review.base.ref)} has moved. Compare with the new state to approve.`;
  if (total === 0) return 'Nothing changed, so there is nothing to approve.';
  if (open.length > 0)
    return `Look at ${open.length === 1 ? 'the last open file' : `${open.length} more files`} to approve.`;
  if (concern === 0) return 'A file cannot be read now, so this cannot be approved.';
  return concern === 1 ? 'One file has a concern.' : `${concern} files have a concern.`;
}

/** The files that do not have a valid OK yet. */
export const withoutOk = (paths: string[], review: Review, progress: ReviewProgress): string[] =>
  paths.filter((path) => settleState([path], review, progress) !== 'ok');

type AllDrawn = Record<string, Drawn>;

/** The files whose change was not fully on screen as it is now. */
export function notSeen(
  paths: string[],
  { review, fingerprints }: ReviewState,
  drawn: AllDrawn,
): string[] {
  return paths.filter((path) => {
    const found = drawn[drawnKey(review.id, path)];
    return !found || found.fingerprint !== fingerprints[path] || !isAllSeen(found);
  });
}

/** Why no verdict can be given now. '' when every change was on screen as it is now. */
export function whyNoVerdict(paths: string[], state: ReviewState, drawn: AllDrawn): string {
  const missing = notSeen(paths, state, drawn);
  const [first] = missing;
  if (first === undefined) return '';
  if (paths.length > 1)
    return `Look at every change first. ${missing.length} of ${paths.length} files were not fully looked at yet.`;
  const found = drawn[drawnKey(state.review.id, first)];
  if (!found) return 'Open the changes first. They were not on screen yet.';
  if (found.locked)
    return 'This file cannot be shown now, so it takes no verdict. The Changes tab says why.';
  if (found.fingerprint !== state.fingerprints[first])
    return 'This is not the code as it is now. Look at the changes again first.';
  if (hasUnseen(found)) return `${found.seen.size} of ${found.total} changed parts seen.`;
  return `This text may hide changes. Tick "${CHECKED}" in the Changes tab first.`;
}

/** The first of these files that is open on the page and has parts that were not in view yet. */
export const withUnseenParts = (
  paths: string[],
  state: ReviewState,
  drawn: AllDrawn,
): string | undefined =>
  notSeen(paths, state, drawn).find((path) => {
    const found = drawn[drawnKey(state.review.id, path)];
    if (!found || found.locked) return false;
    return found.fingerprint === state.fingerprints[path] && hasUnseen(found);
  });

/** The versions that were on screen, to send with a verdict. */
export const drawnVersions = (
  paths: string[],
  reviewId: string,
  drawn: AllDrawn,
): Record<string, string> =>
  Object.fromEntries(
    paths.map((path) => [path, drawn[drawnKey(reviewId, path)]?.fingerprint ?? '']),
  );

/** The shortest name that no other file in the list has: 'index.ts', or 'billing/index.ts'. */
export function shortNames(paths: string[]): Map<string, string> {
  const ending = (path: string, parts: number) => path.split('/').slice(-parts).join('/');
  const names = new Map<string, string>();
  const name = (group: string[], parts: number): void => {
    for (const [short, same] of Map.groupBy(group, (path) => ending(path, parts))) {
      const [only] = same;
      if (same.length === 1 && only !== undefined) names.set(only, short);
      else name(same, parts + 1);
    }
  };
  name([...new Set(paths)], 1);
  return names;
}

/** The version a decision was made on. The server adds words when files were not committed. */
export function decidedVersion(headSha: string): string {
  if (headSha.startsWith('no commit yet')) return 'files on disk, no commit yet';
  return `commit ${shortSha(headSha)}`;
}

export const settleLabel: Record<SettleState, string> = {
  none: 'No changes',
  open: 'No verdict yet',
  stale: 'Needs a new look',
  concern: 'Concern',
  ok: 'OK',
};

/** The reading order says where to start. The guide names what needs the most care. */
export const withRiskLabel = (guide: string): string =>
  guide.replace(/^(\W*)Start with:/im, '$1Where the risk is:');
