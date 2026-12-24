import type { Point } from '@p32/core';
import type { Anchor } from './geometry.ts';

const RADIUS = 10;
const distance = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

/** The point some way from one point towards another. */
function towards(from: Point, to: Point, length: number): Point {
  const share = length / (distance(from, to) || 1);
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

/** An SVG path through all points with soft corners. */
export function roundedPath(points: Point[]): string {
  return points
    .map((point, i) => {
      const before = points[i - 1];
      const after = points[i + 1];
      if (!before) return `M${point.x},${point.y}`;
      if (!after) return `L${point.x},${point.y}`;
      const radius = Math.min(RADIUS, distance(before, point) / 2, distance(point, after) / 2);
      const start = towards(point, before, radius);
      const end = towards(point, after, radius);
      return `L${start.x},${start.y} Q${point.x},${point.y} ${end.x},${end.y}`;
    })
    .join(' ');
}

/** The point halfway along the line, for its label. */
export function middleOf(points: Point[]): Point {
  const steps = points.slice(1).map((to, i) => ({ from: points[i] ?? to, to }));
  let left = steps.reduce((sum, { from, to }) => sum + distance(from, to), 0) / 2;
  for (const { from, to } of steps) {
    const length = distance(from, to);
    if (left <= length) return towards(from, to, left);
    left -= length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

/** Where the line ends and which side of the box it reaches. */
export function endOf(points: Point[]): Anchor | null {
  const end = points.at(-1);
  const before = points.at(-2);
  if (!end || !before) return null;
  const dx = end.x - before.x;
  const dy = end.y - before.y;
  if (Math.abs(dy) >= Math.abs(dx)) return { ...end, side: dy > 0 ? 'top' : 'bottom' };
  return { ...end, side: dx > 0 ? 'left' : 'right' };
}
