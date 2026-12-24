import {
  ancestors,
  type Box,
  type DriftFinding,
  EMPTY,
  type FileChange,
  type MapIndex,
  ownerOf,
  type RefList,
  type ReviewProgress,
  ROOT_ID,
  type SettleState,
  WORKTREE,
} from '@p32/core';
import { dateTime, shortSha } from '../../design/format.ts';

export interface ChangeGroup {
  box: Box;
  files: { change: FileChange; ownerId: string }[];
}

/** Changed files under the top box they belong to. Files without a box go to their folder's box. */
export function groupByTopBox(files: FileChange[], index: MapIndex): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>();
  for (const change of files) {
    const ownerId = ownerOf(index, change.path);
    const chain = [...ancestors(index, ownerId).map((box) => box.id), ownerId];
    const topId = chain.find((id) => id !== ROOT_ID) ?? ROOT_ID;
    const box = index.byId.get(topId);
    if (!box) continue;
    const group = groups.get(topId) ?? { box, files: [] };
    group.files.push({ change, ownerId });
    groups.set(topId, group);
  }
  return [...groups.values()].toSorted((a, b) => (a.box.id < b.box.id ? -1 : 1));
}

const FIT_ORDER = { beyond: 0, unclear: 1, fits: 2 };

/** Drift findings for some files, the worst first. */
export function findingsFor(findings: DriftFinding[], paths: string[]): DriftFinding[] {
  const wanted = new Set(paths);
  return findings
    .filter((finding) => wanted.has(finding.path))
    .toSorted((a, b) => FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || (a.path < b.path ? -1 : 1));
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
  if (ref === WORKTREE) return 'Working files';
  if (ref === EMPTY) return 'Nothing';
  if (plainFolder) {
    const snapshot = commits.find((commit) => commit.sha === ref);
    return snapshot ? snapshotName(snapshot) : 'an earlier snapshot';
  }
  const pull = /^refs\/p32\/pr-(\d+)$/.exec(ref);
  return pull ? `PR #${pull[1]}` : shortSha(ref);
}

export const snapshotName = ({ subject, date }: RefList['commits'][number]): string =>
  `${subject}, ${dateTime(date)}`;

/** What a review looks at, in a few words. Also the title when the person writes none. */
export function reviewScope(base: string, head: string, context: RefContext): string {
  if (base === EMPTY)
    return `Everything in ${head === WORKTREE ? context.project : refName(head, context)}`;
  if (context.plainFolder) return `Changes since ${refName(base, context)}`;
  return `${refName(head, context)} into ${refName(base, context)}`;
}

/** The next file still to settle after the current one, or just the next file when all are settled. */
export function nextPath(paths: string[], current: string | undefined, open: string[]): string {
  const start = current ? paths.indexOf(current) + 1 : 0;
  const order = [...paths.slice(start), ...paths.slice(0, start)];
  return order.find((path) => open.includes(path)) ?? order[0] ?? '';
}

/** What still has to happen before the review can be approved. */
export function whyNot({ total, open, concern }: ReviewProgress): string {
  if (total === 0) return 'Nothing changed, so there is nothing to approve.';
  if (open.length > 0)
    return `Settle ${open.length === 1 ? 'the last open file' : `${open.length} more files`} to approve.`;
  return concern === 1 ? 'One file has a concern.' : `${concern} files have a concern.`;
}

export const settleLabel: Record<SettleState, string> = {
  none: 'No changes',
  open: 'Not settled',
  stale: 'Code changed after your verdict',
  concern: 'Concern',
  ok: 'OK',
};
