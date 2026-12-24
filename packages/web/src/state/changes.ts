import { type FileChange, type MapDiff, readingOrder } from '@p32/core';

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
