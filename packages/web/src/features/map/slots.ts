import type { ViewLine } from '@p32/core';
import { facingSides, type Rect, type Side } from './geometry.ts';

/** How far along a box side a line starts and ends, from 0 to 1. */
export interface Slots {
  from: number;
  to: number;
}

/** Spreads the lines that share a box side, in the order of the boxes they go to. */
export function spreadLines(lines: ViewLine[], rects: Map<string, Rect>): Map<string, Slots> {
  const slots = new Map<string, Slots>(lines.map((line) => [line.id, { from: 0.5, to: 0.5 }]));
  const ends = lines.flatMap((line) => {
    const from = rects.get(line.from);
    const to = rects.get(line.to);
    if (!from || !to) return [];
    const [fromSide, toSide] = facingSides(from, to);
    return [
      {
        id: line.id,
        end: 'from' as const,
        key: `${fromSide} ${line.from}`,
        at: along(to, fromSide),
      },
      { id: line.id, end: 'to' as const, key: `${toSide} ${line.to}`, at: along(from, toSide) },
    ];
  });
  for (const shared of Map.groupBy(ends, ({ key }) => key).values()) {
    const sorted = shared.toSorted((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    for (const [i, { id, end }] of sorted.entries()) {
      const slot = slots.get(id);
      if (slot) slot[end] = (i + 1) / (sorted.length + 1);
    }
  }
  return slots;
}

const along = (rect: Rect, side: Side): number =>
  side === 'top' || side === 'bottom' ? rect.x + rect.width / 2 : rect.y + rect.height / 2;
