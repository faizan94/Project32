import type { LineKind } from '@p32/core';

export interface LineEnds {
  kind: LineKind;
  from: string;
  to: string;
}

/** The reverse of core's lineId. null when the text is not a line id. */
export function parseLineId(id: string): LineEnds | null {
  const match = /^(import|link|realizes):(.+?)->(.+)$/.exec(id);
  if (!match) return null;
  const [, kind, from, to] = match;
  return from && to ? { kind: kind as LineKind, from, to } : null;
}
