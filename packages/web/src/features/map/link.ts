import type { MapIndex } from '@p32/core';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import { putLink } from './edits.ts';

/** Draws a line between two boxes, after asking for the reason. */
export async function askLink(index: MapIndex, from: string, to: string): Promise<void> {
  const reason = await ask({
    title: 'Connect these boxes',
    body: `${index.byId.get(from)?.title ?? from} to ${index.byId.get(to)?.title ?? to}`,
    confirm: 'Add line',
    input: { label: 'Why are they connected?', required: true },
  });
  if (reason !== null) editOverlay((overlay) => putLink(overlay, from, to, reason));
}
