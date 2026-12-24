import { REST_PART } from '@p32/core';
import type { Workspace } from '../../state/workspace.ts';
import { gapNotes, hasGaps, isUnread } from './gaps.ts';

/** What was not read in each part, and which parts no other part uses. */
export function partNotes(
  workspace: Pick<Workspace, 'map' | 'index' | 'parts' | 'partsView'>,
): Record<string, string> {
  const { boxes, lines } = workspace.partsView;
  const used = new Set(lines.filter((line) => line.change !== 'removed').map((line) => line.to));
  const notes = gapNotes(workspace, boxes);
  const unused = hasGaps(workspace.map)
    ? 'No other part uses this, as far as the map knows.'
    : 'No other part uses this.';
  for (const box of boxes) {
    if (box.id === REST_PART || used.has(box.id) || isUnread(workspace, box)) continue;
    notes[box.id] = [notes[box.id], unused].filter(Boolean).join(' ');
  }
  return notes;
}
