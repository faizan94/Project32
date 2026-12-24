import {
  ancestors,
  type FileChange,
  type MapDiff,
  type MapIndex,
  ownerOf,
  readingOrder,
} from '@p32/core';

/**
 * Changed files by every box they touch: the boxes around where a file is now and around where
 * it came from. The same answer as changedFilesUnder in core, but for all boxes in one pass.
 */
export function filesByBox(files: FileChange[], index: MapIndex): Map<string, FileChange[]> {
  const found = new Map<string, FileChange[]>();
  for (const file of files) {
    const ids = new Set<string>();
    for (const path of [file.path, file.oldPath]) {
      if (path === undefined) continue;
      const owner = ownerOf(index, path);
      for (const id of [owner, ...ancestors(index, owner).map((box) => box.id)]) ids.add(id);
    }
    for (const id of ids) {
      const list = found.get(id);
      if (list) list.push(file);
      else found.set(id, [file]);
    }
  }
  return found;
}

/**
 * The change with its files in the order to read them. Every list of changed files comes from
 * here, so they all agree. The map of a review also holds what was removed, which is left out.
 */
export function inReadingOrder(diff: MapDiff): MapDiff {
  const { map, boxes, lines, files } = diff;
  const head = {
    ...map,
    boxes: map.boxes.filter((box) => boxes[box.id]?.status !== 'removed'),
    lines: map.lines.filter((line) => lines[line.id] !== 'removed'),
  };
  const place = new Map(readingOrder(head, files).map((path, i) => [path, i]));
  const at = ({ path }: FileChange) => place.get(path) ?? files.length;
  return { ...diff, files: files.toSorted((a, b) => at(a) - at(b)) };
}
