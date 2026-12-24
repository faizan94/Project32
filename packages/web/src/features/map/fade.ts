import type { MapDiff, MapView } from '@p32/core';
import { create } from 'zustand';

/** In a review the map opens on what changed. The person can turn that off until the page reloads. */
export const useFade = create<{ on: boolean }>(() => ({ on: true }));
export const toggleFade = (): void => useFade.setState(({ on }) => ({ on: !on }));

/** Changed boxes and their direct neighbours. null when nothing here changed, so nothing fades. */
export function brightBoxes({ boxes, lines }: MapView, diff: MapDiff): Set<string> | null {
  const isChanged = (id: string) => (diff.boxes[id]?.status ?? 'unchanged') !== 'unchanged';
  const bright = new Set(boxes.map(({ id }) => id).filter(isChanged));
  if (bright.size === 0) return null;
  for (const { from, to } of lines) {
    if (isChanged(from)) bright.add(to);
    if (isChanged(to)) bright.add(from);
  }
  return bright;
}
