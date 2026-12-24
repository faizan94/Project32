import type { Point } from '@p32/core';

export interface Rect extends Point {
  width: number;
  height: number;
}
export type Side = 'top' | 'right' | 'bottom' | 'left';
export interface Anchor extends Point {
  side: Side;
}

const center = (rect: Rect): Point => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/** The two sides that face each other. */
export function facingSides(from: Rect, to: Rect): [Side, Side] {
  const a = center(from);
  const b = center(to);
  const gapY = Math.max(to.y - (from.y + from.height), from.y - (to.y + to.height));
  // The layout puts layers below each other, so up and down come first.
  if (gapY > 0) return b.y >= a.y ? ['bottom', 'top'] : ['top', 'bottom'];
  return b.x >= a.x ? ['right', 'left'] : ['left', 'right'];
}

/** The point on a side of a box. share says how far along it, from 0 to 1. */
function pointOn(rect: Rect, side: Side, share: number): Anchor {
  if (side === 'top' || side === 'bottom')
    return {
      x: rect.x + rect.width * share,
      y: side === 'top' ? rect.y : rect.y + rect.height,
      side,
    };
  return {
    x: side === 'left' ? rect.x : rect.x + rect.width,
    y: rect.y + rect.height * share,
    side,
  };
}

/** Where a line leaves one box and reaches the other. */
export function anchors(
  from: Rect,
  to: Rect,
  slots: { from: number; to: number },
): [Anchor, Anchor] {
  const [start, end] = facingSides(from, to);
  return [pointOn(from, start, slots.from), pointOn(to, end, slots.to)];
}

export type Direction = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

/** The closest box in a direction, for moving with the arrow keys. */
export function neighbor(
  boxes: (Rect & { id: string })[],
  fromId: string,
  direction: Direction,
): string | null {
  const from = boxes.find((box) => box.id === fromId);
  if (!from) return null;
  const start = center(from);
  let best: string | null = null;
  let bestScore = Infinity;
  for (const box of boxes) {
    if (box.id === fromId) continue;
    const dx = center(box).x - start.x;
    const dy = center(box).y - start.y;
    const vertical = direction === 'ArrowUp' || direction === 'ArrowDown';
    const ahead = { ArrowUp: -dy, ArrowDown: dy, ArrowLeft: -dx, ArrowRight: dx }[direction];
    if (ahead <= 0) continue;
    // Being off to the side counts double, so the move feels straight.
    const score = ahead + 2 * Math.abs(vertical ? dx : dy);
    if (score < bestScore) {
      best = box.id;
      bestScore = score;
    }
  }
  return best;
}

export interface View extends Point {
  zoom: number;
}

const MARGIN = 24;

/** The smallest move that brings a box fully on screen. null when it already is. */
export function viewShowing(
  box: Rect,
  view: View,
  screen: { width: number; height: number },
): View | null {
  const move = (start: number, size: number, room: number): number => {
    if (start < MARGIN) return MARGIN - start;
    // A box bigger than the screen shows its start.
    return Math.min(0, Math.max(room - MARGIN - size - start, MARGIN - start));
  };
  const dx = move(box.x * view.zoom + view.x, box.width * view.zoom, screen.width);
  const dy = move(box.y * view.zoom + view.y, box.height * view.zoom, screen.height);
  return dx === 0 && dy === 0 ? null : { x: view.x + dx, y: view.y + dy, zoom: view.zoom };
}

/** Zooms around the middle of the screen, between the smallest and biggest zoom. */
export function zoomed(
  view: View,
  factor: number,
  screen: { width: number; height: number },
  [min, max]: [number, number],
): View {
  const zoom = Math.min(max, Math.max(min, view.zoom * factor));
  const ratio = zoom / view.zoom;
  const middle = { x: screen.width / 2, y: screen.height / 2 };
  return {
    x: middle.x - (middle.x - view.x) * ratio,
    y: middle.y - (middle.y - view.y) * ratio,
    zoom,
  };
}
