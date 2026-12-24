import type { Point } from '@p32/core';
import type { Rect } from './geometry.ts';

export type BoxRect = Rect & { id: string };

/** Room kept around a box that has to move. */
const GAP = 24;

const overlaps = (a: Rect, b: Rect, gap: number): boolean =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

/** Moves boxes that lie on another one to the nearest free spot. Earlier boxes keep their place. */
export function separate(boxes: BoxRect[]): Record<string, Point> {
  const placed: BoxRect[] = [];
  for (const box of boxes) {
    const isFree = placed.every((other) => !overlaps(box, other, 0));
    placed.push(isFree ? box : { ...box, ...nearestSpot(box, placed) });
  }
  return Object.fromEntries(placed.map(({ id, x, y }) => [id, { x, y }]));
}

/** The nearest free spot always touches the room around other boxes, so only those are tried. */
function nearestSpot(box: Rect, others: Rect[]): Point {
  const xs = others.flatMap((other) => [other.x - box.width - GAP, other.x + other.width + GAP]);
  const ys = others.flatMap((other) => [other.y - box.height - GAP, other.y + other.height + GAP]);
  // Nearest first, so the search can stop early. Equal distances always sort the same way.
  const byDistance = (from: number) => (a: number, b: number) =>
    Math.abs(a - from) - Math.abs(b - from) || a - b;
  const sortedX = [box.x, ...xs].toSorted(byDistance(box.x));
  const sortedY = [box.y, ...ys].toSorted(byDistance(box.y));
  let best: Point = box;
  let shortest = Infinity;
  for (const x of sortedX) {
    if (Math.abs(x - box.x) >= shortest) break;
    for (const y of sortedY) {
      const distance = Math.hypot(x - box.x, y - box.y);
      if (distance >= shortest) break;
      if (others.some((other) => overlaps({ ...box, x, y }, other, GAP))) continue;
      best = { x, y };
      shortest = distance;
      break;
    }
  }
  return best;
}
