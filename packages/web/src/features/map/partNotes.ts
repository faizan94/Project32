import { type MapView, REST_PART } from '@p32/core';

/** One sentence on each part that no other part uses, and what the map cannot tell. */
export function partNotes({ boxes, lines }: MapView, gaps: string): Record<string, string> {
  const used = new Set(lines.filter((line) => line.change !== 'removed').map((line) => line.to));
  const note = ['No other part uses this.', gaps].filter(Boolean).join(' ');
  return Object.fromEntries(
    boxes.filter(({ id }) => id !== REST_PART && !used.has(id)).map(({ id }) => [id, note]),
  );
}
