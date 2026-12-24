import { filesUnder, type Line, type MapDoc, type MapIndex } from '@p32/core';
import type { LineEnds } from '../../state/lines.ts';

/** The real lines a drawn line stands for: those between anything inside its two ends. */
export function underlyingLines(map: MapDoc, index: MapIndex, ends: LineEnds): Line[] {
  const inside = (id: string) => new Set([id, ...filesUnder(index, id).map((box) => box.id)]);
  const from = inside(ends.from);
  const to = inside(ends.to);
  return map.lines.filter(
    (line) => line.kind === ends.kind && from.has(line.from) && to.has(line.to),
  );
}
