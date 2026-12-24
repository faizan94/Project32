import {
  type Box,
  filesUnder,
  type Gap,
  gapWords,
  type MapDoc,
  partOf,
  REST_PART,
  unreadWords,
} from '@p32/core';
import type { Workspace } from '../../state/workspace.ts';

type Known = Pick<Workspace, 'map' | 'index' | 'parts'>;

/** The files in a part, a folder or a file that were not read, so their imports are not known. */
function unreadIn({ map, index, parts }: Known, box: Box): Gap[] {
  const paths = new Set(filesUnder(index, box.id).map((file) => file.path));
  const isInside = (path: string): boolean =>
    box.kind === 'part'
      ? (partOf(parts, path)?.id ?? REST_PART) === box.id
      : box.path === path || paths.has(path);
  return (map.gaps ?? []).filter(({ reason, path }) => reason !== 'unresolved' && isInside(path));
}

/** True when nothing in the box was read. The map then knows nothing about its imports. */
export const isUnread = (known: Known, box: Box): boolean =>
  new Set(unreadIn(known, box).map(({ path }) => path)).size >= Math.max(1, box.fileCount);

/** Something was not read or followed, so "nothing uses this" may be wrong. */
export const hasGaps = ({ gaps = [] }: MapDoc): boolean => gaps.length > 0;

/** Names what was not read, on the box that holds it. */
export function gapNotes(known: Known, boxes: Box[]): Record<string, string> {
  if (!hasGaps(known.map)) return {};
  const noteOf = (box: Box): string =>
    box.kind === 'file'
      ? unreadWords(known.map, box.path)
      : gapWords({ ...known.map, gaps: unreadIn(known, box) });
  const notes = boxes.map((box) => [box.id, noteOf(box)]);
  return Object.fromEntries(notes.filter(([, note]) => note));
}
