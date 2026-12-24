import type { Point } from '@p32/core';
import { touches } from './fit.ts';
import type { Anchor, Rect } from './geometry.ts';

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

/** The point at a share of the line, from 0 to 1. */
function pointAt(points: Point[], share: number): Point {
  const steps = points.slice(1).map((to, i) => ({ from: points[i] ?? to, to }));
  let left = steps.reduce((sum, { from, to }) => sum + distance(from, to), 0) * share;
  for (const { from, to } of steps) {
    const length = distance(from, to);
    if (left <= length) return towards(from, to, left);
    left -= length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

/** Tried in this order, so the label is as close to the middle as it can be. */
const SHARES = Array.from(
  { length: 41 },
  (_, i) => 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.02,
);

/** The middle of the label where it touches no box. null when there is no room for it. */
export function freeSpot(
  points: Point[],
  size: { width: number; height: number },
  boxes: Rect[],
): Point | null {
  const isFree = ({ x, y }: Point) => {
    const label = { x: x - size.width / 2, y: y - size.height / 2, ...size };
    return !boxes.some((box) => touches(label, box));
  };
  return SHARES.map((share) => pointAt(points, share)).find(isFree) ?? null;
}

/** Points along a curve with two control points, close enough to place a label. */
export function curvePoints([a, b, c, d]: [Point, Point, Point, Point]): Point[] {
  return Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    const u = 1 - t;
    const at = (key: 'x' | 'y') =>
      u ** 3 * a[key] + 3 * u * u * t * b[key] + 3 * u * t * t * c[key] + t ** 3 * d[key];
    return { x: at('x'), y: at('y') };
  });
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
