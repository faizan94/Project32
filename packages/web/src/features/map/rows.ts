import type { Point } from '@p32/core';
import { FRAME_TITLE, type LayoutInput, type LayoutResult } from './layout.ts';

interface Item {
  id: string;
  width: number;
  height: number;
}
const GAP = 28;
const PADDING = 14;

/** Places items next to each other and starts a new row when one is full. */
function inRows(items: Item[], width: number): Item & { at: Record<string, Point> } {
  const at: Record<string, Point> = {};
  let [x, y, rowHeight, widest] = [0, 0, 0, 0];
  for (const item of items) {
    if (x > 0 && x + item.width > width) {
      y += rowHeight + GAP;
      x = 0;
      rowHeight = 0;
    }
    at[item.id] = { x, y };
    x += item.width + GAP;
    rowHeight = Math.max(rowHeight, item.height);
    widest = Math.max(widest, x - GAP);
  }
  return { id: '', at, width: widest, height: y + rowHeight };
}

/** A simple layout without the library, for when that fails. The same input gives the same rows. */
export function plainRows({ boxes, frames, shape }: LayoutInput): LayoutResult {
  const width = shape === 'wide' ? 1200 : shape === 'parts' ? 900 : 700;
  if (!frames) return { positions: inRows(boxes, width).at, routes: {}, frames: {} };
  const inside = frames.map((id) => {
    const rows = inRows(
      boxes.filter(({ frame }) => frame === id),
      600,
    );
    return {
      ...rows,
      id,
      width: rows.width + 2 * PADDING,
      height: rows.height + FRAME_TITLE + PADDING,
    };
  });
  const outer = inRows(inside, width);
  const result: LayoutResult = { positions: {}, routes: {}, frames: {} };
  for (const { id, at, width: frameWidth, height } of inside) {
    const corner = outer.at[id] ?? { x: 0, y: 0 };
    result.frames[id] = { ...corner, width: frameWidth, height };
    for (const [boxId, { x, y }] of Object.entries(at))
      result.positions[boxId] = { x: corner.x + PADDING + x, y: corner.y + FRAME_TITLE + y };
  }
  return result;
}
