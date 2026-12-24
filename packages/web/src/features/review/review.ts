import {
  ancestors,
  type Box,
  type DriftFinding,
  type FileChange,
  type MapIndex,
  ownerOf,
  ROOT_ID,
  type SettleState,
  WORKTREE,
} from '@p32/core';
import { shortSha } from '../../design/format.ts';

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

/** A name people can read for a branch, commit, pull request or the files on disk. */
export function refName(ref: string): string {
  if (ref === WORKTREE) return 'Working files';
  const pull = /^refs\/p32\/pr-(\d+)$/.exec(ref);
  return pull ? `PR #${pull[1]}` : shortSha(ref);
}

export const settleLabel: Record<SettleState, string> = {
  none: 'No changes',
  open: 'Not settled',
  stale: 'Code changed after your verdict',
  concern: 'Concern',
  ok: 'OK',
};
